type Mode = 'confirm' | 'prompt' | 'alert';

let queue: Promise<unknown> = Promise.resolve();

function openDialog(
  mode: Mode,
  message: string,
  initial = ''
): Promise<string | boolean | null> {
  return new Promise((resolve, reject) => {
    const previous = document.activeElement;
    const dialog = document.createElement('dialog');
    dialog.className = 'ui-dialog';

    const heading = document.createElement('h2');
    heading.id = 'ui-dialog-' + crypto.randomUUID();
    heading.textContent =
      mode === 'confirm' ? 'Confirmar' :
      mode === 'prompt' ? 'Preencher informação' :
      'Informação';

    dialog.setAttribute('aria-labelledby', heading.id);

    const text = document.createElement('p');
    text.textContent = message;
    dialog.append(heading, text);

    const input = document.createElement('input');
    input.value = initial;
    input.setAttribute('aria-label', message);

    if (mode === 'prompt') dialog.append(input);

    const actions = document.createElement('div');
    actions.className = 'ui-dialog-actions';

    let settled = false;
    const cancelled = mode === 'prompt' ? null : false;

    function finish(value: string | boolean | null) {
      if (settled) return;
      settled = true;
      dialog.close();
      dialog.remove();

      if (previous instanceof HTMLElement && previous.isConnected) {
        previous.focus();
      }

      resolve(value);
    }

    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'Cancelar';
    cancel.onclick = () => finish(cancelled);

    const accept = document.createElement('button');
    accept.type = 'button';
    accept.textContent = mode === 'alert' ? 'Fechar' : 'Confirmar';
    accept.onclick = () => finish(
      mode === 'prompt' ? input.value : true
    );

    if (mode !== 'alert') actions.append(cancel);

    actions.append(accept);
    dialog.append(actions);

    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      finish(cancelled);
    });

    input.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        finish(input.value);
      }
    });

    document.body.append(dialog);

    try {
      dialog.showModal();

      if (mode === 'prompt') {
        input.focus();
        input.select();
      } else if (mode === 'confirm') {
        cancel.focus();
      } else {
        accept.focus();
      }
    } catch (error) {
      dialog.remove();
      reject(error);
    }
  });
}

function enqueue(mode: Mode, message: string, initial = '') {
  const task = queue.then(() => openDialog(mode, message, initial));
  queue = task.catch(() => undefined);
  return task;
}

export async function uiConfirm(message: string): Promise<boolean> {
  return (await enqueue('confirm', message)) === true;
}

export async function uiPrompt(
  message: string,
  initial = ''
): Promise<string | null> {
  const result = await enqueue('prompt', message, initial);
  return typeof result === 'string' ? result : null;
}

export async function uiAlert(message: string): Promise<void> {
  await enqueue('alert', message);
}

export function uiNotify(
  message: string,
  type: 'success' | 'error' | 'warning' | 'info' = 'info'
): void {
  let container = document.getElementById('ui-toast-container');

  if (!container) {
    container = document.createElement('div');
    container.id = 'ui-toast-container';
    document.body.append(container);
  }

  const toast = document.createElement('div');
  toast.className = 'ui-toast ui-toast-' + type;
  toast.setAttribute('role', type === 'error' ? 'alert' : 'status');

  const content = document.createElement('span');
  content.textContent = message;

  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = '×';
  close.setAttribute('aria-label', 'Fechar notificação');
  close.onclick = () => toast.remove();

  toast.append(content, close);
  container.append(toast);

  if (type !== 'error') {
    window.setTimeout(() => toast.remove(), 6000);
  }
}