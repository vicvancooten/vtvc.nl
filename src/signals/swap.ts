/** Puts new values in the open page, without any movement of their own. */

export const aside = () => document.querySelector<HTMLElement>('.aside')!;

export function put(part: '.bird' | '.record' | '.music', next: HTMLElement) {
  const now = aside().querySelector<HTMLElement>(part);
  const then = next.querySelector<HTMLElement>(part);
  if (!then) now?.remove();
  else if (now) patch(now, then);
  // A screen reader meets the bird before the music, also when it turns up later.
  // Not after() or append(): the Worker's own types, checked along with these, have other ones.
  else aside().insertBefore(then, part === '.bird' ? aside().querySelector('picture')!.nextSibling : null);
}

/** What turned up later, such as a new bird, moves on the same beat as the record. */
export function keepTime() {
  const beats = document
    .getAnimations()
    .filter((animation) => animation instanceof CSSAnimation && /(bump|ring|nod)$/.test(animation.animationName));
  // One that only starts now has no start time yet, and then they all start together.
  const start = beats.find((animation) => animation.startTime !== null)?.startTime;
  if (start == null) return;
  for (const animation of beats) animation.startTime = start;
}

/** Changes only what differs, so that focus stays on a link and a record keeps its place. */
function patch(now: Element, next: Element) {
  // What the visitor turned by hand keeps its own attributes.
  if (!now.hasAttribute('data-by-hand')) {
    for (const { name } of [...now.attributes]) if (!next.hasAttribute(name)) now.removeAttribute(name);
    for (const { name, value } of next.attributes) {
      if (now.getAttribute(name) !== value) now.setAttribute(name, value);
    }
  }

  const children = [...now.children];
  const alike =
    children.length === next.children.length &&
    children.every((child, index) => child.tagName === next.children[index]!.tagName);
  if (alike && children.length) {
    children.forEach((child, index) => patch(child, next.children[index]!));
  } else if (!alike || now.textContent !== next.textContent) {
    now.replaceChildren(...next.childNodes);
  }
}
