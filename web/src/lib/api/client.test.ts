import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.fn<typeof fetch>();
let navigatorLocksDescriptor: PropertyDescriptor | undefined;
let navigatorLocksOverridden = false;

function jsonResponse(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function csrfResponse(token: string): Response {
  return jsonResponse(200, { success: true, data: { csrfToken: token } });
}

function csrfFailure(code: string): Response {
  return jsonResponse(403, {
    success: false,
    error: { code, message: 'CSRF check failed.' },
  });
}

beforeEach(() => {
  vi.resetModules();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  if (navigatorLocksOverridden) {
    if (navigatorLocksDescriptor) {
      Object.defineProperty(navigator, 'locks', navigatorLocksDescriptor);
    } else {
      Reflect.deleteProperty(navigator, 'locks');
    }
    navigatorLocksDescriptor = undefined;
    navigatorLocksOverridden = false;
  }
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('API request recovery', () => {
  it('retries only transient API query errors, at most twice', async () => {
    const { ApiError, shouldRetryApiQuery } = await import('./client');

    expect(
      shouldRetryApiQuery(0, new ApiError('Offline', 'NETWORK_ERROR', null, 0)),
    ).toBe(true);
    expect(
      shouldRetryApiQuery(
        1,
        new ApiError('Unavailable', 'SERVER_ERROR', null, 503),
      ),
    ).toBe(true);
    expect(
      shouldRetryApiQuery(2, new ApiError('Offline', 'NETWORK_ERROR', null, 0)),
    ).toBe(false);
    expect(
      shouldRetryApiQuery(
        0,
        new ApiError('Unauthenticated', 'UNAUTHENTICATED', null, 401),
      ),
    ).toBe(false);
    expect(
      shouldRetryApiQuery(
        0,
        new ApiError('Rate limited', 'RATE_LIMITED', null, 429),
      ),
    ).toBe(false);
  });

  it('retries an exact stale-CSRF failure once with the same serialized JSON body', async () => {
    const { apiRequest } = await import('./client');
    fetchMock
      .mockResolvedValueOnce(csrfResponse('csrf-old'))
      .mockResolvedValueOnce(csrfFailure('CSRF_TOKEN_INVALID'))
      .mockResolvedValueOnce(csrfResponse('csrf-new'))
      .mockResolvedValueOnce(
        jsonResponse(200, { success: true, data: { saved: true } }),
      );

    await expect(
      apiRequest('/admin/products', {
        method: 'POST',
        headers: { 'X-Client-Test': 'preserved' },
        body: { title: 'Flower' },
      }),
    ).resolves.toEqual({ saved: true });

    expect(fetchMock).toHaveBeenCalledTimes(4);
    const firstRequest = fetchMock.mock.calls[1];
    const retryRequest = fetchMock.mock.calls[3];
    expect(firstRequest[0]).toBe('/api/admin/products');
    expect(retryRequest[0]).toBe(firstRequest[0]);
    expect(firstRequest[1]?.method).toBe('POST');
    expect(retryRequest[1]?.method).toBe('POST');
    expect(new Headers(firstRequest[1]?.headers).get('X-CSRF-Token')).toBe(
      'csrf-old',
    );
    expect(new Headers(retryRequest[1]?.headers).get('X-CSRF-Token')).toBe(
      'csrf-new',
    );
    expect(new Headers(retryRequest[1]?.headers).get('X-Client-Test')).toBe(
      'preserved',
    );
    expect(retryRequest[1]?.credentials).toBe(firstRequest[1]?.credentials);
    expect(retryRequest[1]?.body).toBe(firstRequest[1]?.body);
  });

  it('preserves the original FormData object on a stale-CSRF retry', async () => {
    const { apiRequest } = await import('./client');
    const body = new FormData();
    body.append('file-name', 'artwork.png');
    fetchMock
      .mockResolvedValueOnce(csrfResponse('csrf-old'))
      .mockResolvedValueOnce(csrfFailure('CSRF_TOKEN_INVALID'))
      .mockResolvedValueOnce(csrfResponse('csrf-new'))
      .mockResolvedValueOnce(
        jsonResponse(200, { success: true, data: { uploaded: true } }),
      );

    await expect(
      apiRequest('/artwork', { method: 'POST', body }),
    ).resolves.toEqual({ uploaded: true });

    expect(fetchMock.mock.calls[1][1]?.body).toBe(body);
    expect(fetchMock.mock.calls[3][1]?.body).toBe(body);
    expect([...body.entries()]).toEqual([['file-name', 'artwork.png']]);
  });

  it('does not retry other CSRF failures or the CSRF retry itself', async () => {
    const { apiRequest } = await import('./client');
    fetchMock
      .mockResolvedValueOnce(csrfResponse('csrf-old'))
      .mockResolvedValueOnce(csrfFailure('CSRF_FORBIDDEN'));

    await expect(
      apiRequest('/admin/products', {
        method: 'POST',
        body: { title: 'Flower' },
      }),
    ).rejects.toMatchObject({ code: 'CSRF_FORBIDDEN', status: 403 });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    vi.resetModules();
    fetchMock.mockReset();
    const retryClient = await import('./client');
    fetchMock
      .mockResolvedValueOnce(csrfResponse('csrf-old'))
      .mockResolvedValueOnce(csrfFailure('CSRF_TOKEN_INVALID'))
      .mockResolvedValueOnce(csrfResponse('csrf-new'))
      .mockResolvedValueOnce(csrfFailure('CSRF_TOKEN_INVALID'));

    await expect(
      retryClient.apiRequest('/admin/products', {
        method: 'POST',
        body: { title: 'Flower' },
      }),
    ).rejects.toMatchObject({ code: 'CSRF_TOKEN_INVALID', status: 403 });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('preserves the server error when CSRF setup is rate limited', async () => {
    const { apiRequest } = await import('./client');
    fetchMock.mockResolvedValueOnce(
      jsonResponse(429, {
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests.',
        },
      }),
    );

    await expect(
      apiRequest('/admin/products', {
        method: 'POST',
        body: { title: 'Flower' },
      }),
    ).rejects.toMatchObject({ code: 'RATE_LIMITED', status: 429 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('coordinates session refresh through the same-origin Web Lock', async () => {
    const { apiRequest } = await import('./client');
    const lockRequest = vi.fn(
      async (_name: string, callback: () => Promise<void>) => callback(),
    );
    navigatorLocksDescriptor = Object.getOwnPropertyDescriptor(
      navigator,
      'locks',
    );
    navigatorLocksOverridden = true;
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: { request: lockRequest },
    });

    fetchMock
      .mockResolvedValueOnce(
        jsonResponse(401, {
          success: false,
          error: { code: 'UNAUTHENTICATED', message: 'Session expired.' },
        }),
      )
      .mockResolvedValueOnce(csrfResponse('csrf-test'))
      .mockResolvedValueOnce(
        jsonResponse(200, {
          success: true,
          data: { message: 'Session refreshed' },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, { success: true, data: { loaded: true } }),
      );

    await expect(apiRequest('/admin/dashboard')).resolves.toEqual({
      loaded: true,
    });
    expect(lockRequest).toHaveBeenCalledOnce();
    expect(lockRequest).toHaveBeenCalledWith(
      'dainty-bloom-session-refresh',
      expect.any(Function),
    );
  });

  it('refreshes and retries an authenticated custom request with its upload body', async () => {
    const { api } = await import('./client');
    const referenceImage = new File(['image'], 'reference.png', {
      type: 'image/png',
    });
    fetchMock
      .mockResolvedValueOnce(csrfResponse('csrf-token'))
      .mockResolvedValueOnce(
        jsonResponse(401, {
          success: false,
          error: { code: 'UNAUTHENTICATED', message: 'Session expired.' },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          success: true,
          data: { message: 'Session refreshed' },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          success: true,
          data: { message: 'Request received' },
        }),
      );

    await expect(
      api.submitCustomProductRequest({
        name: 'Customer',
        email: 'customer@example.test',
        subject: 'Custom product request',
        message: 'A custom request with an image.',
        token: 'message-token',
        submissionId: 'submission-id',
        requestDetails: {
          description: 'A custom request with an image.',
          productName: 'Custom print',
          productType: 'canvas',
        },
        imagePurpose: 'reference',
        referenceImage,
      }),
    ).resolves.toEqual({ message: 'Request received' });

    expect(fetchMock).toHaveBeenCalledTimes(4);
    const firstRequest = fetchMock.mock.calls[1];
    const retryRequest = fetchMock.mock.calls[3];
    expect(firstRequest[0]).toBe('/api/messages');
    expect(retryRequest[0]).toBe(firstRequest[0]);
    expect(retryRequest[1]?.method).toBe('POST');
    expect(retryRequest[1]?.body).toBe(firstRequest[1]?.body);
    expect([...(retryRequest[1]?.body as FormData).entries()]).toEqual(
      expect.arrayContaining([
        ['submissionId', 'submission-id'],
        ['imagePurpose', 'reference'],
        ['referenceImage', referenceImage],
      ]),
    );
  });

  it('retries protected deletes after refreshing an expired access token', async () => {
    const { api } = await import('./client');
    fetchMock
      .mockResolvedValueOnce(csrfResponse('csrf-token'))
      .mockResolvedValueOnce(
        jsonResponse(401, {
          success: false,
          error: { code: 'UNAUTHENTICATED', message: 'Session expired.' },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          success: true,
          data: { message: 'Session refreshed' },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, { success: true, data: { deleted: true } }),
      );

    await expect(
      api.deleteProductMedia('product-id', 'media-id'),
    ).resolves.toEqual({ deleted: true });

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock.mock.calls[1][0]).toBe(
      '/api/admin/products/product-id/media/media-id',
    );
    expect(fetchMock.mock.calls[1][1]?.method).toBe('DELETE');
    expect(fetchMock.mock.calls[3][0]).toBe(fetchMock.mock.calls[1][0]);
    expect(fetchMock.mock.calls[3][1]?.method).toBe('DELETE');
  });

  it('shares one fresh token fetch across concurrent stale-token failures', async () => {
    const { apiRequest } = await import('./client');
    let csrfFetches = 0;
    let mutationFetches = 0;
    fetchMock.mockImplementation(async (input, init) => {
      if (String(input) === '/api/auth/csrf') {
        csrfFetches += 1;
        return csrfResponse(`csrf-${csrfFetches}`);
      }

      mutationFetches += 1;
      const token = new Headers(init?.headers).get('X-CSRF-Token');
      if (token === 'csrf-1') return csrfFailure('CSRF_TOKEN_INVALID');
      return jsonResponse(200, { success: true, data: { saved: true } });
    });

    const results = await Promise.all([
      apiRequest('/admin/products/one', { method: 'POST', body: { id: 1 } }),
      apiRequest('/admin/products/two', { method: 'POST', body: { id: 2 } }),
    ]);

    expect(results).toEqual([{ saved: true }, { saved: true }]);
    expect(csrfFetches).toBe(2);
    expect(mutationFetches).toBe(4);
  });

  it('does not log out when the session refresh fails due to a network error', async () => {
    const { apiRequest } = await import('./client');
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse(401, {
          success: false,
          error: { code: 'UNAUTHENTICATED', message: 'Session expired.' },
        }),
      )
      .mockResolvedValueOnce(csrfResponse('csrf-test'))
      .mockRejectedValueOnce(new TypeError('Network unavailable'));

    await expect(apiRequest('/admin/dashboard')).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      status: 0,
    });
    expect(dispatchSpy).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'auth:logged-out' }),
    );
  });

  it('logs out when the refresh token is explicitly rejected', async () => {
    const { apiRequest } = await import('./client');
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse(401, {
          success: false,
          error: { code: 'UNAUTHENTICATED', message: 'Session expired.' },
        }),
      )
      .mockResolvedValueOnce(csrfResponse('csrf-test'))
      .mockResolvedValueOnce(
        jsonResponse(401, {
          success: false,
          error: { code: 'REFRESH_TOKEN_INVALID', message: 'Sign in again.' },
        }),
      );

    await expect(apiRequest('/admin/dashboard')).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
      status: 401,
    });
    expect(dispatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'auth:logged-out' }),
    );
  });

  it('ends the local admin session when the server explicitly requires MFA again', async () => {
    const { apiRequest } = await import('./client');
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    fetchMock.mockResolvedValueOnce(
      jsonResponse(403, {
        success: false,
        error: {
          code: 'RECENT_MFA_REQUIRED',
          message: 'Recent MFA verification is required.',
        },
      }),
    );

    await expect(apiRequest('/admin/orders')).rejects.toMatchObject({
      code: 'RECENT_MFA_REQUIRED',
      status: 403,
    });
    expect(dispatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'auth:logged-out' }),
    );
  });
});
