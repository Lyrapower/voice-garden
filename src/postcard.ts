// Capture immediately after compositing, before WebGL discards the drawing buffer.
export function setupPostcard(canvas: HTMLCanvasElement) {
  const open = document.querySelector<HTMLButtonElement>('#postcard')!;
  const dialog = document.querySelector<HTMLDialogElement>('#card')!;
  const image = dialog.querySelector('img')!;
  const note = dialog.querySelector('p')!;
  const save = dialog.querySelector('a')!;
  const share = dialog.querySelector<HTMLButtonElement>('#share-card')!;
  let pending = false;
  let generation = 0;
  let file: File | undefined;
  let url: string | undefined;

  function clear() {
    generation++;
    pending = false;
    file = undefined;
    image.hidden = share.hidden = save.hidden = true;
    share.disabled = false;
    image.removeAttribute('src');
    save.removeAttribute('href');
    if (url) URL.revokeObjectURL(url);
    url = undefined;
  }

  if (typeof dialog.showModal !== 'function') {
    open.hidden = true;
    return () => {};
  }
  open.disabled = false;
  dialog.onclose = () => { if (!dialog.open) clear(); };
  open.onclick = () => {
    if (dialog.open) return;
    clear();
    note.textContent = 'Capturing a frame…';
    dialog.showModal();
    pending = true;
  };

  share.onclick = async () => {
    if (!file || share.disabled) return;
    const id = generation;
    share.disabled = true;
    try {
      await navigator.share({ files: [file] });
    } catch (err) {
      if (id === generation && !(err instanceof DOMException && err.name === 'AbortError')) {
        note.textContent = 'Sharing unavailable. Save the PNG instead.';
      }
    } finally {
      if (id === generation) share.disabled = false;
    }
  };

  return () => {
    if (!pending) return;
    pending = false;
    const id = generation;
    const fail = () => {
      if (id !== generation) return;
      clear();
      note.textContent = 'Capture failed. Close and try again.';
    };
    try {
      canvas.toBlob(blob => {
        if (!dialog.open || id !== generation) return;
        if (!blob?.size || blob.type !== 'image/png') return fail();
        try {
          url = URL.createObjectURL(blob);
          image.src = save.href = url;
          image.hidden = save.hidden = false;
          note.textContent = 'Image only · No audio or session data';
        } catch {
          return fail();
        }
        try {
          file = new File([blob], save.download, { type: blob.type });
          share.hidden = !(typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] }));
        } catch {
          share.hidden = true;
        }
      }, 'image/png');
    } catch {
      fail();
    }
  };
}
