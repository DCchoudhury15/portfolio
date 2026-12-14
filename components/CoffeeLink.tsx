/* A small "Buy me a coffee" link to my page on buymeacoffee.com. */
export const COFFEE_URL = "https://buymeacoffee.com/divyanshu15";

export default function CoffeeLink({ note }: { note?: string }) {
  return (
    <div className="coffee ui">
      {note && <p className="coffee-note">{note}</p>}
      <a className="coffee-link" href={COFFEE_URL} target="_blank" rel="noopener noreferrer">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path d="M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M17 11h1.5a2.5 2.5 0 0 1 0 5H17" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path d="M8 3.5c-.6 1 .6 1.6 0 2.6M11.5 3.5c-.6 1 .6 1.6 0 2.6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        Buy me a coffee
      </a>
    </div>
  );
}
