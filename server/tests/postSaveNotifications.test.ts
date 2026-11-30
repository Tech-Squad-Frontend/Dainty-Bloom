import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

const { issueEmailVerificationMock, sendSafelyMock } = vi.hoisted(() => ({
  issueEmailVerificationMock: vi.fn(),
  sendSafelyMock: vi.fn(),
}));

vi.mock('../src/services/emailVerification.service', () => ({
  issueEmailVerification: issueEmailVerificationMock,
}));
vi.mock('../src/services/email.service', () => ({
  sendSafely: sendSafelyMock,
}));

import { env } from '../src/config/env';
import { Message, SiteSettings, User } from '../src/models';
import { registerUser } from '../src/services/auth.service';
import {
  createContactMessage,
  createMessageToken,
} from '../src/services/message.service';
import { createMessageSchema } from '../src/validators/message.validators';

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Message.init(), SiteSettings.init(), User.init()]);
});

beforeEach(() => {
  env.NODE_ENV = 'test';
  issueEmailVerificationMock.mockResolvedValue(undefined);
  sendSafelyMock.mockResolvedValue(true);
});

afterEach(async () => {
  await Promise.all(
    Object.values(mongoose.connection.collections).map((collection) =>
      collection.deleteMany({}),
    ),
  );
  vi.clearAllMocks();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

describe('saved submissions and email delivery', () => {
  it('returns a created customer without waiting for verification email delivery', async () => {
    issueEmailVerificationMock.mockReturnValue(new Promise<void>(() => {}));

    const user = await registerUser({
      name: 'New Customer',
      email: 'new-customer@example.test',
      password: 'a-secure-test-password',
    });

    expect(user.email).toBe('new-customer@example.test');
    expect(issueEmailVerificationMock).toHaveBeenCalledWith(user);
  });

  it('returns a saved custom request without waiting for its email notification', async () => {
    const customer = await User.create({
      name: 'Custom Requester',
      email: 'requester@example.test',
      passwordHash: 'test-password-hash',
      role: 'customer',
    });
    await SiteSettings.create({ contactEmail: 'admin@example.test' });
    sendSafelyMock.mockReturnValue(new Promise<boolean>(() => {}));

    const input = {
      name: customer.name,
      email: customer.email,
      subject: 'Custom product request: Desk ornament',
      message: 'Please make a small custom desk ornament for me.',
      submissionId: '37c87063-1ab2-4c85-9430-f28bd7aeb454',
      type: 'custom_3d_request' as const,
      imagePurpose: 'no_image' as const,
      requestDetails: {
        description: 'Please make a small custom desk ornament for me.',
        productName: 'Desk ornament',
        productType: 'Custom 3D print or figurine',
      },
      token: createMessageToken(Date.now() - 4_000),
    };

    const result = await createContactMessage(
      input,
      undefined,
      customer,
      undefined,
    );

    expect(result.message).toBe('We received your message.');
    await vi.waitFor(() => expect(sendSafelyMock).toHaveBeenCalledTimes(1));
    await createContactMessage(input, undefined, customer, undefined);
    expect(await Message.countDocuments({ submissionId: input.submissionId })).toBe(
      1,
    );
  });

  it('accepts idempotency IDs for custom requests but not other message types', () => {
    const body = {
      name: 'Custom Requester',
      email: 'requester@example.test',
      subject: 'Custom product request',
      message: 'Please make a custom product for me.',
      submissionId: '37c87063-1ab2-4c85-9430-f28bd7aeb454',
      token: 'signed-message-token',
      type: 'custom_3d_request',
      requestDetails: {
        description: 'Please make a custom product for me.',
      },
    };
    const request = {
      params: {},
      query: {},
      body,
    };

    expect(createMessageSchema.safeParse(request).success).toBe(true);
    expect(
      createMessageSchema.safeParse({
        ...request,
        body: { ...body, type: 'bulk_quote' },
      }).success,
    ).toBe(false);
  });
});
