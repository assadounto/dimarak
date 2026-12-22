export function Guide() {
  return (
    <article className="panel">
      <div className="panel-title">
        <h2>Send email</h2>
        <a href="#keys" className="link">
          Manage keys →
        </a>
      </div>
      <p>
        <strong>POST /v1/emails</strong>
      </p>
      <p className="muted">
        Use a verified sender domain and a generated EmailPad API key. The response contains an EmailPad
        ID and the SES message ID.
      </p>
      <div className="code">{`curl -X POST ${location.origin}/v1/emails \\\n  -H "Authorization: Bearer ep_YOUR_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -H "Idempotency-Key: unique-order-id" \\\n  -d '{"from":"hello@emailpad.test","to":"success@example.com","subject":"Hello","text":"Welcome to EmailPad"}'`}</div>
      <h3>Response · 202</h3>
      <div className="code">
        {JSON.stringify(
          { id: "emailpad-message-id", ses_id: "provider-message-id", status: "accepted" },
          null,
          2,
        )}
      </div>
      <h3>Delivery tracking</h3>
      <p className="muted">
        EmailPad processes SES notifications from an SNS topic through an SQS subscription. Accepted
        means SES received the email for processing. Delivered means the recipient’s mail server accepted
        it.
      </p>
    </article>
  );
}
