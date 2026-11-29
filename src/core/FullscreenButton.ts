/**
 * Makes `button` toggle full screen for `frame` (the element around a
 * canvas), focusing `canvas` once there so keys reach it. Hides the button
 * where the browser can't make elements full screen (iPhone Safari).
 */
export default function AttachFullscreenButton(button: HTMLButtonElement, frame: HTMLElement, canvas: HTMLElement) {
  if (!frame.requestFullscreen) {
    button.hidden = true;
    return;
  }
  button.addEventListener('click', () => {
    if (document.fullscreenElement)
      void document.exitFullscreen();
    else
      void frame.requestFullscreen().then(() => canvas.focus({ preventScroll: true })).catch(() => {});
  });
  const label = () => { button.textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; };
  document.addEventListener('fullscreenchange', label);
  label();
}
