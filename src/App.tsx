import { useEffect, useRef, useState } from "react";
import ResponseBlock from "./components/ResponseBlock";
import "./App.css";

const gestures = [
  { symbol: "↔", name: "Pinch in / out", description: "Use two fingers to make the response shorter or more detailed." },
  { symbol: "◌", name: "Draw a lasso", description: "Circle words to see an explanation beside the selected text." },
  { symbol: "⇆", name: "Scrub left and right", description: "Move one finger back and forth across the response to rewrite it." },
  { symbol: "⟵", name: "Two-finger swipe left", description: "Undo your most recent text change." },
  { symbol: "⟶", name: "Two-finger swipe right", description: "Redo a change you just undid." },
  { symbol: "↖", name: "Resume reading", description: "After scrolling to the composer, use the floating shortcut to return to your reading position." },
];

function App() {
  const [prompt, setPrompt] = useState("");
  const [response, setResponse] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState("");
  const [helpOpen, setHelpOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const helpTriggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!helpOpen) return;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setHelpOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      helpTriggerRef.current?.focus();
    };
  }, [helpOpen]);

  const handleGenerate = async () => {
    if (!prompt.trim() || isGenerating) return;
    try {
      setIsGenerating(true);
      setError("");
      const result = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: prompt.trim() }),
      });
      if (!result.ok) throw new Error("Failed to generate response");
      const data: { text: string } = await result.json();
      setResponse(data.text);
      setPrompt("");
    } catch (error) {
      console.error("Error:", error);
      setError("Could not generate a response. Please try again.");
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="app">
      <main className="phone-container">
        <header className="app-header">
          <div className="brand-line">
            <span className="brand-mark" aria-hidden="true">✳</span>
            <div>
              <h1>Beyond Prompts</h1>
              <p className="subtitle">Interact with AI-generated text, naturally.</p>
            </div>
          </div>
          <button ref={helpTriggerRef} type="button" className="help-button" onClick={() => setHelpOpen(true)} aria-label="How to use gestures" aria-haspopup="dialog" title="Gesture guide">?</button>
        </header>

        {response ? (
          <section className="response-section" aria-label="AI-generated response">
            <div className="section-heading"><span className="assistant-dot" aria-hidden="true" /> AI response <span className="section-hint">Touch to interact</span></div>
            <ResponseBlock text={response} />
            <div className="gesture-tip" aria-label="Gesture suggestions">
              <span className="tip-heading">TRY A GESTURE</span>
              <div className="tip-chips"><span>↔ Pinch to resize</span><span>◌ Circle to explain</span><span>⇆ Scrub to rewrite</span></div>
              <button type="button" className="text-link" onClick={() => setHelpOpen(true)}>See all gestures</button>
            </div>
          </section>
        ) : (
          <section className="welcome-panel" aria-label="Getting started">
            <span className="eyebrow">A MORE NATURAL WAY TO EDIT</span>
            <h2>Don't just prompt. Interact.</h2>
            <p>Ask a question, then use simple touch gestures to reshape the answer, explore a passage, or undo changes.</p>
            <button type="button" className="welcome-guide" onClick={() => setHelpOpen(true)}>Explore the gesture guide <span aria-hidden="true">↗</span></button>
          </section>
        )}

        <div className="prompt-section" id="follow-up-composer">
          <label className="composer-label" htmlFor="prompt-input">{response ? "Ask another question" : "What would you like to explore?"}</label>
          <textarea
            id="prompt-input"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder={response ? "Type your next question..." : "e.g. Explain how renewable energy works..."}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                void handleGenerate();
              }
            }}
          />
          <div className="composer-footer">
            <span className="keyboard-hint">Ctrl / ⌘ + Enter to send</span>
            <button className="send-button" onClick={handleGenerate} disabled={isGenerating || !prompt.trim()}>
              {isGenerating ? "Generating…" : response ? "Send question ↗" : "Generate response ↗"}
            </button>
          </div>
          {error && <p role="alert" className="generation-error">{error}</p>}
        </div>
      </main>

      {helpOpen && (
        <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setHelpOpen(false); }}>
          <section className="gesture-dialog" role="dialog" aria-modal="true" aria-labelledby="guide-title" aria-describedby="guide-subtitle">
            <div className="dialog-header"><div><span className="eyebrow">QUICK START</span><h2 id="guide-title">Your gesture guide</h2><p id="guide-subtitle">Use these gestures directly on the AI response text.</p></div><button ref={closeRef} type="button" className="dialog-close" aria-label="Close gesture guide" onClick={() => setHelpOpen(false)}>×</button></div>
            <div className="gesture-list">{gestures.map((item) => <div className="gesture-guide-item" key={item.name}><span className="gesture-symbol" aria-hidden="true">{item.symbol}</span><div><strong>{item.name}</strong><p>{item.description}</p></div></div>)}</div>
            <p className="guide-footnote">Tip: Two-finger undo and redo are gesture-only, so you can explore without adding extra buttons to the response.</p>
          </section>
        </div>
      )}
    </div>
  );
}

export default App;
