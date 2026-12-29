"use client";

export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="stack">
      <h1>This page could not be loaded</h1>
      <p>The server ran into an error. Its log has the details{error.digest ? `, under ${error.digest}` : ""}.</p>
      <p>
        <button type="button" className="button" onClick={reset}>
          Try again
        </button>
      </p>
    </div>
  );
}
