import ChatRoom, { InviteLink, MaxRouteHops, SafeMime, type Download, type MediaKind, type RemoteMedia } from '../../src/chat/ChatRoom';
import { PostId, type Post } from '../../src/chat/Posts';
import { HasWebCrypto, SafetyCode } from '../../src/core/net/Identity';

// The chat page's script: the lobby (start or join a room) and the room
// itself. All the networking is in ChatRoom; this only shows it. Text from
// other people only ever goes in as text (textContent), never as HTML.

function byId<T extends HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

const lobby = byId('chat-lobby');
const lobbyForm = byId<HTMLFormElement>('chat-lobby-form');
const nameInput = byId<HTMLInputElement>('chat-name');
const codeInput = byId<HTMLInputElement>('chat-code');
const startButton = byId<HTMLButtonElement>('chat-start');
const joinButton = byId<HTMLButtonElement>('chat-join');
const lobbyStatus = byId('chat-lobby-status');

const roomView = byId('chat-room');
const title = byId('chat-title');
const inviteButton = byId<HTMLButtonElement>('chat-invite');
const invitePanel = byId('chat-invite-panel');
const hostInvite = byId('chat-host-invite');
const guestInvite = byId('chat-guest-invite');
const inviteLink = byId<HTMLInputElement>('chat-invite-link');
const replyPaste = byId<HTMLInputElement>('chat-reply-paste');
const replyPanel = byId('chat-reply-panel');
const replyCode = byId<HTMLInputElement>('chat-reply-code');
const mediaButtons: Record<MediaKind, HTMLButtonElement> = {
  mic: byId('chat-mic'),
  camera: byId('chat-camera'),
  screen: byId('chat-screen'),
};
const mediaView = byId('chat-media');
const relayButton = byId<HTMLButtonElement>('chat-relay');
const relayPanel = byId('chat-relay-panel');
const relaySelect = byId<HTMLSelectElement>('chat-relay-via');
const relayWarning = byId('chat-relay-warning');
const log = byId<HTMLOListElement>('chat-log');
const people = byId<HTMLUListElement>('chat-people');
const composer = byId<HTMLFormElement>('chat-composer');
const toSelect = byId<HTMLSelectElement>('chat-to');
const routeToggle = byId<HTMLButtonElement>('chat-route-toggle');
const routePanel = byId('chat-route');
const routeHops = byId('chat-route-hops');
const routePeople = byId('chat-route-people');
const text = byId<HTMLTextAreaElement>('chat-text');
const emojiToggle = byId<HTMLButtonElement>('chat-emoji-toggle');
const emojiPanel = byId('chat-emoji');
const fileInput = byId<HTMLInputElement>('chat-file');

let room: ChatRoom | null = null;
/** A custom route for the next private message (ids, ending with the recipient). */
let route: string[] = [];
let connectTimer = 0;
const localMedia = new Map<MediaKind, MediaStream>();
/** Media tiles by "gamer id/stream id". */
const tiles = new Map<string, HTMLElement>();
/** File messages waiting on their download, by post id. */
const fileViews = new Map<string, { view: HTMLElement, name: string, mime: string }>();

// ---------------------------------------------------------------------------
// Lobby

function remembered(key: string) {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Not remembered; fine.
  }
}

nameInput.value = remembered('chat-name');
if (location.hash.startsWith('#join=')) {
  codeInput.value = location.href;
  // Out of the address bar, so a reload or a shared screenshot doesn't reuse it.
  history.replaceState(null, '', location.pathname + location.search);
  lobbyStatus.textContent = "You've been invited. Enter your name and press Join.";
}

if (!HasWebCrypto()) {
  byId('chat-insecure').hidden = false;
  startButton.disabled = joinButton.disabled = true;
}

function chosenName() {
  const name = nameInput.value.trim().slice(0, 40);
  if (!name) {
    lobbyStatus.textContent = 'Enter your name first.';
    nameInput.focus();
    return null;
  }
  remember('chat-name', name);
  return name;
}

async function enter(open: () => Promise<ChatRoom>, busy: string) {
  startButton.disabled = joinButton.disabled = true;
  lobbyStatus.textContent = busy;
  try {
    showRoom(await open());
  } catch (error) {
    lobbyStatus.textContent = error instanceof Error ? error.message : String(error);
  } finally {
    startButton.disabled = joinButton.disabled = !HasWebCrypto();
  }
}

startButton.addEventListener('click', () => {
  const name = chosenName();
  if (name)
    void enter(() => ChatRoom.Create(name), 'Starting a room…');
});

lobbyForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = chosenName();
  if (!name)
    return;
  if (!codeInput.value.trim()) {
    lobbyStatus.textContent = 'Paste the invite link you were sent, or start a room of your own.';
    codeInput.focus();
    return;
  }
  void enter(() => ChatRoom.Join(codeInput.value.trim(), name), 'Connecting…');
});

// ---------------------------------------------------------------------------
// Room

function showRoom(joined: ChatRoom) {
  room = joined;
  route = [];
  log.replaceChildren();
  lobby.hidden = true;
  roomView.hidden = false;
  codeInput.value = '';
  lobbyStatus.textContent = '';

  joined.Events.Post = (post) => addPost(post);
  joined.Events.Private = (post) => addPrivate(post);
  joined.Events.Notice = (notice) => addNotice(notice);
  joined.Events.Members = () => renderPeople();
  joined.Events.File = (postId, download) => renderDownload(postId, download);
  joined.Events.MediaAdded = (media) => addMedia(media);
  joined.Events.MediaRemoved = (gamer, streamId) => removeTile(`${gamer.Id}/${streamId}`);
  joined.Events.Ended = (reason) => leave(reason === 'SessionFull' ? 'That room is full.'
    : reason === 'HostEndedSession' ? "The host left, and you weren't connected directly to whoever took over."
      : joined.Session.IsConnected ? 'Lost the connection to the host. Ask for a new invite link to rejoin.'
        : "Couldn't connect to the room. Ask for a new invite link, or send them your reply code.");

  if (joined.Session.IsHost) {
    addNotice(`You started a room. Your safety code is ${SafetyCode(joined.MyId)}.`);
    setPanel(invitePanel, inviteButton, true);
    void newInvite();
  } else {
    addNotice('Connecting to the room…');
    watchConnecting(joined);
  }
  renderPeople();
  text.focus();
}

/** Joining: shows how it's going, and the reply code if it's taking a while. */
function watchConnecting(joined: ChatRoom) {
  const started = performance.now();
  clearInterval(connectTimer);
  connectTimer = window.setInterval(() => {
    if (room !== joined) {
      clearInterval(connectTimer);
      return;
    }
    if (joined.Session.IsConnected) {
      clearInterval(connectTimer);
      replyPanel.hidden = true;
      addNotice(`You're in. Your safety code is ${SafetyCode(joined.MyId)}.`);
      renderPeople();
      return;
    }
    const code = joined.Session.ReplyCode;
    if (code && (performance.now() - started > 8000 || !joined.Session.SendsReplyAutomatically)) {
      replyCode.value = code;
      replyPanel.hidden = false;
    }
    title.textContent = 'Connecting…';
  }, 500);
}

function leave(reason?: string) {
  clearInterval(connectTimer);
  for (const stream of localMedia.values())
    for (const track of stream.getTracks())
      track.stop();
  localMedia.clear();
  for (const button of Object.values(mediaButtons))
    button.setAttribute('aria-pressed', 'false');
  relayButton.setAttribute('aria-pressed', 'false');
  relayButton.textContent = 'Relay…';
  setPanel(relayPanel, relayButton, false);
  room?.Leave();
  room = null;
  for (const tile of tiles.values())
    tile.remove();
  tiles.clear();
  fileViews.clear();
  mediaView.hidden = true;
  roomView.hidden = true;
  replyPanel.hidden = true;
  lobby.hidden = false;
  lobbyStatus.textContent = reason ?? '';
  startButton.focus();
}

byId('chat-leave').addEventListener('click', () => leave());

async function copy(input: HTMLInputElement, button: HTMLButtonElement) {
  try {
    await navigator.clipboard.writeText(input.value);
    button.textContent = 'Copied';
  } catch {
    input.select();
    button.textContent = 'Press Ctrl+C';
  }
  setTimeout(() => { button.textContent = 'Copy'; }, 2000);
}

async function newInvite() {
  if (!room?.Session.IsHost)
    return;
  inviteLink.value = 'Making a link…';
  try {
    inviteLink.value = InviteLink(await room.Session.CreateInvite());
  } catch (error) {
    inviteLink.value = '';
    addNotice(`Couldn't make an invite: ${error instanceof Error ? error.message : error}`);
  }
}

byId('chat-invite-copy').addEventListener('click', (e) => void copy(inviteLink, e.currentTarget as HTMLButtonElement));
byId('chat-reply-copy').addEventListener('click', (e) => void copy(replyCode, e.currentTarget as HTMLButtonElement));
byId('chat-invite-new').addEventListener('click', () => void newInvite());
byId('chat-reply-accept').addEventListener('click', () => {
  const code = replyPaste.value.trim();
  if (!room || !code)
    return;
  room.Session.AcceptReply(code).then(({ connected }) => {
    replyPaste.value = '';
    addNotice('Reply accepted; connecting…');
    void connected.then((open) => { if (!open) addNotice("They couldn't connect. Try a new invite link."); });
  }, (error: unknown) => addNotice(error instanceof Error ? error.message : String(error)));
});

/** Shows or hides a panel, with its button's aria-expanded. */
function setPanel(panel: HTMLElement, button: HTMLButtonElement, open: boolean) {
  panel.hidden = !open;
  button.setAttribute('aria-expanded', String(open));
}

function togglePanel(panel: HTMLElement, button: HTMLButtonElement) {
  // hidden is also "until-found" (hidden, but found by find-in-page): opens too.
  setPanel(panel, button, panel.hidden !== false);
}

inviteButton.addEventListener('click', () => {
  togglePanel(invitePanel, inviteButton);
  if (!invitePanel.hidden && room?.Session.IsHost && !inviteLink.value)
    void newInvite();
});
routeToggle.addEventListener('click', () => togglePanel(routePanel, routeToggle));
emojiToggle.addEventListener('click', () => togglePanel(emojiPanel, emojiToggle));
relayButton.addEventListener('click', () => togglePanel(relayPanel, relayButton));

relaySelect.addEventListener('change', () => {
  if (!room)
    return;
  try {
    room.SetRelay(relaySelect.value || null);
  } catch (error) {
    addNotice(error instanceof Error ? error.message : String(error));
  }
  renderRelay();
});

/** The relay panel: who this player's media goes through, with a warning while it's on. */
function renderRelay() {
  if (!room)
    return;
  const via = room.RelayVia;
  const direct = room.Session.Members.filter((m) => m.Id !== room?.MyId && room?.IsDirect(m.Id));
  relaySelect.replaceChildren(new Option("Straight to everyone I'm connected to", ''),
    ...direct.map((m) => new Option(`Through ${room?.NameOf(m.Id)}`, m.Id)));
  relaySelect.value = via ?? '';
  relayWarning.hidden = !via;
  relayWarning.textContent = via ? `${room.NameOf(via)} can see and hear everything you send while this is on, and passes it on to everyone else.` : '';
  relayButton.setAttribute('aria-pressed', String(Boolean(via)));
  relayButton.textContent = via ? `Relay: ${room.NameOf(via)}` : 'Relay…';
}

// Escape closes whichever panel is open, back to its button.
roomView.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape')
    return;
  for (const [panel, button] of [[emojiPanel, emojiToggle], [routePanel, routeToggle], [relayPanel, relayButton], [invitePanel, inviteButton]] as const)
    if (!panel.hidden) {
      setPanel(panel, button, false);
      button.focus();
      e.preventDefault();
      return;
    }
});

emojiPanel.addEventListener('click', (e) => {
  const emoji = (e.target as HTMLElement).closest('button')?.dataset.emoji;
  if (!emoji)
    return;
  const start = text.selectionStart, end = text.selectionEnd;
  text.setRangeText(emoji, start, end, 'end');
  text.focus();
});

// ---------------------------------------------------------------------------
// People and routes

function describe(id: string) {
  if (!room)
    return '';
  if (id === room.MyId)
    return 'you';
  if (room.IsDirect(id))
    return 'connected';
  // No direct connection: calls and video don't reach them (unless relayed), messages go round.
  const link = room.Session.LinkState(id);
  const direct = link.state === 'retrying' ? `no direct connection after ${link.tries} ${link.tries === 1 ? 'try' : 'tries'}, trying again` : 'connecting directly…';
  const via = room.FindRoute(id);
  return via ? `${direct} · messages through ${via.slice(0, -1).map((hop) => room?.NameOf(hop)).join(', ')}` : direct;
}

/** How far the last failed attempt at a direct connection got, for the tooltip. */
function linkDetail(id: string) {
  const failed = room && id !== room.MyId && !room.IsDirect(id) ? room.Session.LinkState(id).failed : null;
  return failed ? `Last try: ${failed}` : '';
}

function renderPeople() {
  if (!room)
    return;
  const members = room.Session.Members;
  const hostId = room.Session.AllGamers.find((g) => g.IsHost)?.Id ?? (room.Session.IsHost ? room.MyId : '');
  title.textContent = room.Session.IsConnected ? `Room · ${members.length} ${members.length === 1 ? 'person' : 'people'}` : 'Connecting…';
  hostInvite.hidden = !room.Session.IsHost;
  guestInvite.hidden = room.Session.IsHost;

  people.replaceChildren(...members.map((member) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    const name = document.createElement('span');
    name.textContent = room?.NameOf(member.Id) + (member.Id === hostId ? ' (host)' : '');
    const detail = document.createElement('span');
    detail.className = 'chat-person-detail';
    detail.textContent = `${SafetyCode(member.Id)} · ${describe(member.Id)}`;
    button.append(name, detail);
    // Shown, not a tooltip: phones have none, and are where this mostly happens.
    const failed = linkDetail(member.Id);
    if (failed) {
      const last = document.createElement('span');
      last.className = 'chat-person-detail';
      last.textContent = failed;
      button.append(last);
    }
    button.disabled = member.Id === room?.MyId;
    button.title = 'Send a private message';
    button.addEventListener('click', () => {
      toSelect.value = member.Id;
      text.focus();
    });
    item.append(button);
    return item;
  }));

  const selected = toSelect.value;
  const others = members.filter((m) => m.Id !== room?.MyId);
  toSelect.replaceChildren(new Option('Everyone', ''), ...others.map((m) => new Option(`${room?.NameOf(m.Id)} (private)`, m.Id)));
  toSelect.value = others.some((m) => m.Id === selected) ? selected : '';

  routePeople.replaceChildren(...others.map((member) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = room?.NameOf(member.Id) ?? '';
    button.disabled = route.includes(member.Id) || route.length >= MaxRouteHops;
    button.addEventListener('click', () => {
      route.push(member.Id);
      renderRoute();
      renderPeople();
    });
    return button;
  }));
  renderRoute();
  renderRelay();
}

function renderRoute() {
  routeHops.textContent = route.length ? ['You', ...route.map((id) => room?.NameOf(id))].join(' → ') : 'none (the message goes the shortest way)';
  routeToggle.setAttribute('aria-pressed', String(route.length > 0));
}

byId('chat-route-clear').addEventListener('click', () => {
  route = [];
  renderPeople();
});

// ---------------------------------------------------------------------------
// Messages

function nearBottom() {
  return log.scrollHeight - log.scrollTop - log.clientHeight < 60;
}

function append(item: HTMLElement) {
  const stick = nearBottom();
  log.append(item);
  // Not too many in the page at once.
  while (log.childElementCount > 1500)
    log.firstElementChild?.remove();
  if (stick)
    log.scrollTop = log.scrollHeight;
}

function addNotice(notice: string) {
  const item = document.createElement('li');
  item.className = 'chat-notice';
  item.textContent = notice;
  append(item);
}

/** Text, with web addresses as links (opened without telling the site where from). */
function linkified(value: string) {
  const fragment = document.createDocumentFragment();
  let last = 0;
  for (const match of value.matchAll(/\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/g)) {
    fragment.append(value.slice(last, match.index));
    const link = document.createElement('a');
    link.href = match[0];
    link.textContent = match[0];
    link.target = '_blank';
    link.rel = 'noopener noreferrer nofollow';
    fragment.append(link);
    last = (match.index ?? 0) + match[0].length;
  }
  fragment.append(value.slice(last));
  return fragment;
}

function messageItem(post: Post, label: string) {
  const item = document.createElement('li');
  item.className = 'chat-message';
  if (post.from === room?.MyId)
    item.classList.add('chat-mine');
  const meta = document.createElement('span');
  meta.className = 'chat-meta';
  const time = new Date(post.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  meta.textContent = `${label} · ${time}`;
  item.append(meta);
  return item;
}

function sizeText(bytes: number) {
  return bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(0)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function addPost(post: Post) {
  const body = post.body;
  const name = post.from === room?.MyId ? 'You' : `${body.name} (${SafetyCode(post.from).slice(0, 4)})`;
  const item = messageItem(post, name);
  if (body.type === 'text') {
    item.append(linkified(body.text));
  } else if (body.type === 'file') {
    const view = document.createElement('div');
    view.className = 'chat-file';
    item.append(`Shared ${body.file.name} (${sizeText(body.file.size)})`, view);
    fileViews.set(PostId(post), { view, name: body.file.name, mime: body.file.mime });
    const state = room?.DownloadState(PostId(post));
    if (state)
      renderDownload(PostId(post), state);
  }
  append(item);
}

function renderDownload(postId: string, download: Download) {
  const entry = fileViews.get(postId);
  if (!entry || !room)
    return;
  const { view, name } = entry;
  if (download.url) {
    const link = document.createElement('a');
    link.href = download.url;
    link.download = name;
    link.textContent = 'Save';
    view.replaceChildren(link);
    // Only plain image types are shown (see SafeMime); the file's own, local copy.
    if (SafeMime(entry.mime) !== 'application/octet-stream') {
      const img = document.createElement('img');
      img.src = download.url;
      img.alt = name;
      view.append(img);
    }
    return;
  }
  if (download.received === 0 && !download.failed && !view.querySelector('progress')) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Download';
    button.addEventListener('click', () => {
      button.disabled = true;
      room?.Download(postId);
    });
    view.replaceChildren(button);
    return;
  }
  const progress = document.createElement('progress');
  progress.max = download.total;
  progress.value = download.received;
  progress.setAttribute('aria-label', `Downloading ${name}`);
  const status = document.createElement('span');
  status.textContent = download.failed ?? `${Math.round(download.received / download.total * 100)}%`;
  view.replaceChildren(progress, status);
}

function addPrivate(post: Post) {
  if (post.body.type !== 'private')
    return;
  const item = messageItem(post, `Private from ${post.body.name} (${SafetyCode(post.from).slice(0, 4)})`);
  item.classList.add('chat-private');
  item.append(linkified(post.body.text));
  append(item);
}

composer.addEventListener('submit', (e) => {
  e.preventDefault();
  void send();
});

text.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    void send();
  }
});

async function send() {
  if (!room || !text.value.trim())
    return;
  const value = text.value;
  const to = route.length ? route[route.length - 1] : toSelect.value;
  try {
    if (!to) {
      await room.SendText(value);
    } else {
      const path = route.length ? [...route] : room.FindRoute(to);
      if (!path)
        throw new Error(`There's no way to reach ${room.NameOf(to)} yet: nobody connected to you is connected to them.`);
      const post = await room.SendPrivate(value, path);
      const via = path.length > 1 ? ` via ${path.slice(0, -1).map((id) => room?.NameOf(id)).join(' → ')}` : '';
      const item = messageItem(post, `Private to ${room.NameOf(to)}${via}`);
      item.classList.add('chat-private');
      item.append(linkified(post.body.type === 'private' ? post.body.text : ''));
      append(item);
      log.scrollTop = log.scrollHeight;
    }
    text.value = '';
  } catch (error) {
    addNotice(error instanceof Error ? error.message : String(error));
  }
}

fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  fileInput.value = '';
  if (!file || !room)
    return;
  addNotice(`Preparing ${file.name}…`);
  room.ShareFile(file).catch((error: unknown) => addNotice(error instanceof Error ? error.message : String(error)));
});

// ---------------------------------------------------------------------------
// Media

function tile(key: string, label: string, stream: MediaStream, muted: boolean) {
  let figure = tiles.get(key);
  if (!figure) {
    figure = document.createElement('figure');
    figure.className = 'chat-tile';
    const video = document.createElement('video');
    video.autoplay = true;
    video.playsInline = true;
    video.muted = muted;
    video.srcObject = stream;
    figure.append(video, document.createElement('figcaption'));
    tiles.set(key, figure);
    mediaView.append(figure);
  }
  const caption = figure.querySelector('figcaption');
  if (caption)
    caption.textContent = label;
  // Sound only: no picture to show, but it still has to play.
  figure.hidden = stream.getVideoTracks().length === 0;
  mediaView.hidden = ![...tiles.values()].some((t) => !t.hidden);
}

function removeTile(key: string) {
  tiles.get(key)?.remove();
  tiles.delete(key);
  mediaView.hidden = ![...tiles.values()].some((t) => !t.hidden);
}

function addMedia({ gamer, stream, kind, origin }: RemoteMedia) {
  const sender = room?.NameOf(gamer.Id) ?? gamer.Gamertag;
  const name = origin ? room?.NameOf(origin) ?? 'Someone' : sender;
  const label = (kind === 'screen' ? `${name}'s screen` : name) + (origin ? ` (passed on by ${sender})` : '');
  tile(`${gamer.Id}/${stream.id}`, label, stream, false);
  stream.addEventListener('addtrack', () => tile(`${gamer.Id}/${stream.id}`, label, stream, false));
}

async function toggleMedia(kind: MediaKind) {
  if (!room)
    return;
  const button = mediaButtons[kind];
  const current = localMedia.get(kind);
  if (current) {
    for (const track of current.getTracks())
      track.stop();
    localMedia.delete(kind);
    room.SetMedia(kind, null);
    removeTile(`me/${kind}`);
    button.setAttribute('aria-pressed', 'false');
    return;
  }
  try {
    const stream = kind === 'screen'
      ? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
      : await navigator.mediaDevices.getUserMedia(kind === 'mic' ? { audio: true } : { video: true });
    if (!room) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    localMedia.set(kind, stream);
    room.SetMedia(kind, stream);
    button.setAttribute('aria-pressed', 'true');
    if (kind !== 'mic')
      tile(`me/${kind}`, kind === 'screen' ? 'Your screen' : 'You', stream, true);
    // Sharing stopped from the browser's own controls.
    for (const track of stream.getTracks())
      track.addEventListener('ended', () => {
        if (localMedia.get(kind) === stream && stream.getTracks().every((t) => t.readyState === 'ended'))
          void toggleMedia(kind);
      });
  } catch (error) {
    addNotice(`Couldn't start the ${kind === 'screen' ? 'screen share' : kind}: ${error instanceof Error ? error.message : error}`);
  }
}

for (const [kind, button] of Object.entries(mediaButtons) as [MediaKind, HTMLButtonElement][])
  button.addEventListener('click', () => void toggleMedia(kind));

addEventListener('pagehide', () => room?.Leave());
