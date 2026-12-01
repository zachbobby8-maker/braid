// "Own a watch store?" form. Loaded only when a visitor opens it, so it can never block the vault.
import { $, t, toast, createOverlay } from './dom.js';
import { guessCountry } from './markets.js';
import { sendCopy } from './inbox.js';

export function initStoreForm({ chatLinks, copyText, formatRows, ticketCode, RULE }) {
  const form = $('ptForm');
  const done = $('ptDone');
  let message = '';
  const overlay = createOverlay($('ptBackdrop'), $('ptModal'));

  const build = (data, ticket) => formatRows([
    [t('partnermsg.heading')], [RULE], [t('partnermsg.request'), ticket],
    [t('partnermsg.store'), data.store], [t('partnermsg.owner'), data.owner], [t('partnermsg.where'), data.where],
    [t('partnermsg.stock'), data.stockLabel], [t('partnermsg.volume'), data.volumeLabel],
    [t('partnermsg.contact'), data.contact], [t('partnermsg.note'), data.note || t('partnermsg.noNote')],
  ]);

  function reset() {
    message = '';
    form.reset();
    $('ptCountry').value = guessCountry();
    form.hidden = false;
    done.hidden = true;
    $('ptInboxNote').hidden = true;
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const ticket = ticketCode('STO');
    message = build({
      store: $('ptStore').value.trim(), owner: $('ptOwner').value.trim(),
      where: `${$('ptCity').value.trim()}, ${t(`market.${$('ptCountry').value}`)}`,
      stockLabel: t(`partner.stockOpt.${$('ptStock').value}`),
      volumeLabel: t(`partner.volOpt.${$('ptVolume').value}`),
      contact: $('ptContact').value.trim(), note: $('ptMessage').value.trim(),
    }, ticket);
    sendCopy($('ptInboxNote'), {
      kind: 'partner', ticket, title: $('ptStore').value.trim(), contact: $('ptContact').value.trim(),
      country: $('ptCountry').value, text: message,
    });
    const links = chatLinks(message);
    $('ptWa').href = links.wa;
    $('ptTg').href = links.tg;
    $('ptTicket').textContent = `#${ticket}`;
    $('ptSummary').textContent = message;
    form.hidden = true;
    done.hidden = false;
    done.scrollIntoView({ block: 'nearest' });
  });
  $('ptTg').addEventListener('click', async () => { if (await copyText(message)) toast(t('toast.tgCopied')); });
  $('ptCopy').addEventListener('click', async () => { toast(t((await copyText(message)) ? 'toast.copied' : 'toast.copyFailed')); });
  $('ptAnother').addEventListener('click', () => { reset(); $('ptStore').focus(); });
  $('ptClose').addEventListener('click', () => overlay.close());
  return { open() { reset(); overlay.open($('ptStore')); }, close: overlay.close, isOpen: overlay.isOpen };
}
