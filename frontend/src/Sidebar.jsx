
function Sidebar({
  onNewConversation,
  onOpenComplaint,
  onOpenEmail,
}) {
  const goToSection = (sectionId) => {
    document.getElementById(sectionId)?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <span className="sidebar-logo">🎙️</span>
        <div>
          <h2>VoiceBridge</h2>
          <p>AI ASSISTANT</p>
        </div>
      </div>

      <p className="sidebar-label">WORKSPACE</p>

      <nav className="sidebar-nav">
        <button
          type="button"
          className="sidebar-link"
          onClick={() => goToSection("home-section")}
        >
          <span>⌂</span> Home
        </button>

        <button
          type="button"
          className="sidebar-link"
          onClick={onNewConversation}
        >
          <span>＋</span> New Conversation
        </button>

        <button
          type="button"
          className="sidebar-link"
          onClick={() => goToSection("conversation-history")}
        >
          <span>💬</span> Conversation History
        </button>

        <button
          type="button"
          className="sidebar-link"
          onClick={() => goToSection("document-section")}
        >
          <span>📄</span> Documents
        </button>

        <button
          type="button"
          className="sidebar-link"
          onClick={onOpenComplaint}
        >
          <span>📝</span> Complaints
        </button>

        <button
          type="button"
          className="sidebar-link"
          onClick={onOpenEmail}
        >
          <span>✉️</span> Emails
        </button>
      </nav>

      <div className="sidebar-footer">
        <span className="status-dot" />
        <span>VoiceBridge AI</span>
      </div>
    </aside>
  );
}

export default Sidebar;
