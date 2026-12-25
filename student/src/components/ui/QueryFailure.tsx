"use client";

export default function QueryFailure({ section }: { section: string }) {
  return (
    <section className="student-card p-6" role="alert">
      <p>We couldn’t load {section}. Please try again.</p>
      <button
        className="student-action student-action-primary mt-4"
        onClick={() => window.location.reload()}
      >
        Retry
      </button>
    </section>
  );
}
