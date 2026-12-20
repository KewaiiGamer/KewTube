import emptyDesktopDark from "../../docs/screenshots/api-keys/02-empty-desktop-dark-1280x800.png";
import emptyDesktopLight from "../../docs/screenshots/api-keys/01-empty-desktop-light-1280x800.png";
import phone360Dark from "../../docs/screenshots/api-keys/08-phone-nav-360-dark.png";
import phone360Light from "../../docs/screenshots/api-keys/07-phone-nav-360-light.png";
import phone390Dark from "../../docs/screenshots/api-keys/10-phone-nav-390-dark.png";
import phone390Light from "../../docs/screenshots/api-keys/09-phone-nav-390-light.png";
import populatedDesktopDark from "../../docs/screenshots/api-keys/06-populated-desktop-dark-1280x800.png";
import populatedDesktopLight from "../../docs/screenshots/api-keys/05-populated-desktop-light-1280x800.png";
import tokenDesktopDark from "../../docs/screenshots/api-keys/04-one-time-token-desktop-dark-1280x800.png";
import tokenDesktopLight from "../../docs/screenshots/api-keys/03-one-time-token-desktop-light-1280x800.png";

const screenshots = [
  { image: emptyDesktopLight, label: "Empty list · desktop light" },
  { image: emptyDesktopDark, label: "Empty list · desktop dark" },
  { image: tokenDesktopLight, label: "One-time token · desktop light" },
  { image: tokenDesktopDark, label: "One-time token · desktop dark" },
  { image: populatedDesktopLight, label: "Populated list · desktop light" },
  { image: populatedDesktopDark, label: "Populated list · desktop dark" },
  { image: phone360Light, label: "Phone navigation · 360px light" },
  { image: phone360Dark, label: "Phone navigation · 360px dark" },
  { image: phone390Light, label: "Phone navigation · 390px light" },
  { image: phone390Dark, label: "Phone navigation · 390px dark" },
];

export function ChangelogScreenshots() {
  return (
    <section className="changelog-screenshots" aria-labelledby="changelog-screenshots-heading">
      <div className="section-heading">
        <h2 id="changelog-screenshots-heading">Screenshots</h2>
        <span>API key management evidence</span>
      </div>
      <div className="changelog-screenshots__grid">
        {screenshots.map((screenshot) => (
          <a key={screenshot.image.src} href={screenshot.image.src} target="_blank" rel="noreferrer">
            <img src={screenshot.image.src} alt={screenshot.label} loading="lazy" />
            <span>{screenshot.label}</span>
          </a>
        ))}
      </div>
    </section>
  );
}
