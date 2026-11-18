import { SkinBody } from "./SkinBody";

interface LaunchPetProps {
  skin: string | null;
  label: string;
}

/**
 * Decorative launch-page pet. The walk/rest cycle is CSS-driven so it stays
 * cheap: no extra WebGL context, no timers, and it never intercepts clicks.
 */
export function LaunchPet({ skin, label }: LaunchPetProps) {
  if (!skin) return null;
  return (
    <div className="launch-pet" aria-hidden="true">
      <span className="launch-pet-shadow" />
      <div className="launch-pet-figure">
        <SkinBody skin={skin} label={label} size={52} />
      </div>
    </div>
  );
}
