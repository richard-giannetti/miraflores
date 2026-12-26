// Prints a sheet written into a new window. Called from here, not from a script inside the sheet: the PMS's security
// headers (public/_headers) block inline scripts. Waits for the sheet's images (a signature) to be drawn.
export function printWhenReady(w: Window) {
  Promise.allSettled([...w.document.images].map((i) => i.decode())).then(() => {
    w.focus();
    w.print();
  });
}
