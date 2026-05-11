export default function Page() {
  return (
    <main
      style={{
        maxWidth: 640,
        margin: "0 auto",
        padding: "64px 24px",
        lineHeight: 1.6,
      }}
    >
      <h1 style={{ marginBottom: 8 }}>Devs PR Bot</h1>
      <p style={{ color: "#a3a3a3", marginTop: 0 }}>
        Tracks PR review state via Slack emoji reactions. Posts a daily
        merged-PR digest to #devs.
      </p>
      <ul>
        <li>
          Slack webhook: <code>/api/slack</code>
        </li>
        <li>
          Daily digest cron: <code>/api/cron/digest</code>
        </li>
      </ul>
    </main>
  );
}
