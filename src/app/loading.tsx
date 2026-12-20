export default function Loading() {
  return (
    <div className="page" aria-label="Loading saved videos" aria-busy="true">
      <div className="skeleton skeleton--heading" />
      <div className="skeleton skeleton--subheading" />
      <div className="video-grid">
        {Array.from({ length: 8 }, (_, index) => (
          <div className="video-card-skeleton" key={index}>
            <div className="skeleton skeleton--thumbnail" />
            <div className="skeleton skeleton--line" />
            <div className="skeleton skeleton--line skeleton--short" />
          </div>
        ))}
      </div>
    </div>
  );
}
