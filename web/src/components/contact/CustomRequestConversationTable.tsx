import { formatDate } from '@/lib/utils/formatDate';

export interface CustomRequestConversationEntry {
  id: string;
  author: string;
  label: string;
  body: string;
  createdAt: string;
  notificationFailed: boolean;
}

export function CustomRequestConversationTable({
  entries,
}: {
  entries: CustomRequestConversationEntry[];
}) {
  if (!entries.length) return null;

  return (
    <div className="custom-request-conversation-table-wrap">
      <table className="custom-request-conversation-table">
        <caption className="visually-hidden">
          Messages and updates from the studio
        </caption>
        <thead>
          <tr>
            <th scope="col">Studio update</th>
            <th scope="col">Message</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.id}>
              <th scope="row">
                <span className="custom-request-conversation-table__label">
                  {entry.label}
                </span>
                <span className="custom-request-conversation-table__author">
                  {entry.author}
                </span>
                <time dateTime={entry.createdAt}>
                  {formatDate(entry.createdAt)}
                </time>
              </th>
              <td>
                <p>{entry.body}</p>
                {entry.notificationFailed ? (
                  <small>
                    This update is saved in your account. Its email notification
                    could not be sent.
                  </small>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
