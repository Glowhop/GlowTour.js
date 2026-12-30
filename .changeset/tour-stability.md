---
"@glowhop/core-tour": patch
"@glowhop/solid-tour": patch
"@glowhop/vanilla-tour": patch
---

Fix steps that stopped responding and reduce the work done on each state update.

- The click or key press that starts a tour without animation no longer triggers `overlayClick` or a shortcut on its first step.
- A step kept by `abort()` stays fully usable: target events can navigate, the popover comes back after a scroll, and a lost target is looked for again.
- `cancel()` refused by `onCancel` while a step is still entering lets that navigation finish.
- Step actions keep running when a framework remounts the target.
- The spotlight and popover catch up with a target that moves during an animation.
- `hidePopover()` works while the popover is coming back, and `showPopover()` no longer moves focus a second time later.
- Overlapping tours with `allowScroll: false` restore the page scroll once the last one ends.
- Monitoring events report the time since `start()` when `onStart` fails, and `"api"` for navigation from step actions.
- Vanilla: changing `directionContent` no longer shows all four pointer directions.
- Solid: `previousLabel` is reactive and triggers accept bound `[handler, data]` click handlers.
- State updates share the frozen step props instead of cloning them.
