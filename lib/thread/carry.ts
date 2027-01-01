/**
 * Carrying the eye from one picture to the next: the name of the pressed
 * thing travels from where it was pressed to where the next view puts it.
 * One small element and one transform animation; nothing at all when the
 * reader asked for reduced motion.
 */

let pressed: { x: number; y: number; at: number } | null = null;

/** Remember where the reader last pressed the picture. */
export function notePress(x: number, y: number) {
  pressed = { x, y, at: performance.now() };
}

/** Where the picture was last pressed, if that was not long ago. */
export function lastPress(maxAgeMs = 120_000): { x: number; y: number } | null {
  return pressed && performance.now() - pressed.at < maxAgeMs ? { x: pressed.x, y: pressed.y } : null;
}

/**
 * Where each view puts the thing it is about: the hub of the companions, the
 * stem of the root's forms, the chosen root among a surah's roots, the middle
 * of the surah map, the pressed word of an ayah. A view may also mark its own
 * with `data-thread-anchor`. Views drawn on a canvas have none, and the flight
 * ends at the middle of the picture.
 */
const ANCHOR = '[data-thread-anchor], .cn-hub, .root-forms-root, .rf-group.is-selected, .sm-centre-arabic, .sm-centre-title, .ayah-word[aria-pressed="true"]';

function anchorPoint(root: ParentNode, fallback: { x: number; y: number }): { x: number; y: number; found: boolean } {
  const anchor = root.querySelector(ANCHOR);
  const box = anchor?.getBoundingClientRect();
  if (!box || (box.width === 0 && box.height === 0)) return { ...fallback, found: false };
  return { x: box.left + box.width / 2, y: box.top + box.height / 2, found: true };
}

/**
 * Fly `label` from `from` to the next view's anchor (an element marked
 * `data-thread-anchor`), or to `fallback` when the view marks none. The next
 * view may take a moment to draw, so the anchor is looked for over a few
 * frames, and only once `arrived` says the next view is the one on screen.
 * Returns a function that cancels the flight.
 */
export function carry(
  label: string,
  from: { x: number; y: number },
  fallback: { x: number; y: number },
  root: ParentNode = document,
  arrived: () => boolean = () => true,
): () => void {
  if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};
  const ghost = document.createElement("div");
  ghost.className = "thread-ghost";
  ghost.textContent = label;
  ghost.setAttribute("aria-hidden", "true");
  ghost.style.left = `${from.x}px`;
  ghost.style.top = `${from.y}px`;
  document.body.appendChild(ghost);

  let frame = 0;
  let animation: Animation | null = null;
  const began = performance.now();
  let since = 0;
  const fly = () => {
    const now = performance.now();
    // The view before is still on screen: its marks are not where this goes.
    if (!arrived() && now - began < 1500) {
      frame = requestAnimationFrame(fly);
      return;
    }
    since ||= now;
    const to = anchorPoint(root, fallback);
    // Give the next view a moment to say where the thing goes.
    if (!to.found && now - since < 450) {
      frame = requestAnimationFrame(fly);
      return;
    }
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    animation = ghost.animate(
      [
        { transform: "translate(-50%, -50%) translate(0, 0) scale(1)", opacity: 1 },
        { transform: `translate(-50%, -50%) translate(${dx}px, ${dy}px) scale(1.15)`, opacity: 1, offset: 0.8 },
        { transform: `translate(-50%, -50%) translate(${dx}px, ${dy}px) scale(1.3)`, opacity: 0 },
      ],
      { duration: 520, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", fill: "forwards" },
    );
    animation.onfinish = () => ghost.remove();
  };
  // Two frames: the view has switched and laid out by then.
  frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(fly);
  });

  return () => {
    cancelAnimationFrame(frame);
    animation?.cancel();
    ghost.remove();
  };
}
