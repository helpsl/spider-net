import NetworkSession, {
  type NetworkSessionEndReason,
  type NetworkSessionEndedEventArgs,
} from "./NetworkSession";
import type InputState from "./InputState";
import type { OnScreenButton } from "./OnScreenControls";
import Buttons from "../types/Buttons";
import NetworkSessionType from "../types/NetworkSessionType";
import ExceptionToString from "../utils/ExceptionToString";

const EndReasonMessages: Record<NetworkSessionEndReason, string> = {
  HostEndedSession: "The host ended the session.",
  Disconnected: "Couldn't connect to the host after a few tries: your two networks may not allow direct connections.",
  SessionFull: "That session is full.",
};

/** How long a status message such as "Invite link copied" stays up, in ms. */
const StatusMessageMs = 6000;
const NoPublicAddress = "Send it to the other player. This device's public address couldn't be found, so only players on your own network can connect.";

export interface SessionLobbyOptions {
  MaxGamers: number;
  MaxLocalGamers: number;
  /**
   * Called once a session has been created or joined, before any of its
   * events are raised: hook GamerJoined, PacketReceived and so on here.
   */
  OnSessionStarted: (session: NetworkSession) => void;
  /** Called after leaving a session, whether the player left or it ended. */
  OnSessionLeft?: () => void;
}

/**
 * Hosting and joining a NetworkSession, shared by every networked game:
 * creating a session, joining one in this browser or from an invite link,
 * the host's invites and the joiner's reply (sent back automatically through
 * public relays, or as a reply code the players copy and paste), and the
 * error and status messages that go with them.
 *
 * A game owns one lobby, reads lobby.Session for the current session, adds
 * SessionButtons to its on-screen buttons, calls UpdateSessionShortcuts in
 * Update while in a session, and draws ErrorMessage, BusyMessage and
 * StatusMessage however suits it.
 */
export default class SessionLobby {
  /** The session being played, or null on the menu / playing alone. */
  Session: NetworkSession | null = null;
  /** Why the last attempt or session failed; cleared when a new one starts. */
  ErrorMessage = "";
  /** Set while creating or joining, so repeated presses don't start another. */
  BusyMessage = "";

  private readonly options: SessionLobbyOptions;
  private statusMessage = "";
  private statusUntil = 0;
  /** Host: the next invite, prepared in advance so copying it is instant. */
  private nextInvite: string | null = null;
  /** Whether nextInvite carries this device's public address. */
  private nextInviteIsPublic = false;
  private preparingInvite = false;

  constructor(options: SessionLobbyOptions) {
    this.options = options;
  }

  /** Short-lived feedback such as "Invite link copied", or "" once it has expired. */
  get StatusMessage() {
    return performance.now() < this.statusUntil ? this.statusMessage : "";
  }

  ShowStatusMessage(message: string) {
    this.statusMessage = message;
    this.statusUntil = performance.now() + StatusMessageMs;
  }

  /**
   * If the page was opened from an invite link, joins that session and
   * drops the code from the address, so reloading doesn't reuse the
   * (single-use) invite. Returns whether it did.
   */
  JoinFromInviteInAddress() {
    if (!location.hash.startsWith('#join='))
      return false;
    const link = location.href;
    history.replaceState(null, '', location.pathname + location.search);
    this.JoinSession(link);
    return true;
  }

  /** Starts hosting a new network session. */
  CreateSession() {
    if (this.BusyMessage || this.Session)
      return;
    this.ErrorMessage = "";
    this.BusyMessage = "Creating session...";

    NetworkSession.Create(NetworkSessionType.SystemLink, this.options.MaxLocalGamers, this.options.MaxGamers)
      .then((session) => {
        this.startSession(session);
        this.prepareInvite();
      })
      .catch((e) => { this.ErrorMessage = ExceptionToString(e); })
      .finally(() => { this.BusyMessage = ""; });
  }

  /**
   * Joins an existing network session: the one an invite code or link
   * points to, or else the first one hosted in another tab of this browser.
   */
  JoinSession(invite?: string) {
    if (this.BusyMessage || this.Session)
      return;
    this.ErrorMessage = "";

    let target: Parameters<typeof NetworkSession.Join>[0];
    if (invite) {
      target = invite;
    } else {
      const availableSessions = NetworkSession.Find(NetworkSessionType.SystemLink, this.options.MaxLocalGamers);
      if (availableSessions.length == 0) {
        this.ErrorMessage = "No network sessions found in this browser.\nTo play with someone else, open their invite link.";
        return;
      }
      target = availableSessions[0];
    }

    this.BusyMessage = "Joining session...";
    NetworkSession.Join(target)
      .then((session) => this.startSession(session))
      .catch((e) => { this.ErrorMessage = ExceptionToString(e); })
      .finally(() => { this.BusyMessage = ""; });
  }

  /** Leaves the current session (if any). */
  LeaveSession() {
    if (!this.Session)
      return;
    this.Session.Dispose();
    this.Session = null;
    this.nextInvite = null;
    this.options.OnSessionLeft?.();
  }

  private startSession(session: NetworkSession) {
    this.Session = session;
    session.ReplyArrived = (connected) => this.watchConnection(session, connected);
    if (session.SendsReplyAutomatically)
      this.ShowStatusMessage("Connecting to the host...");
    session.SessionEnded = (e: NetworkSessionEndedEventArgs) => {
      this.ErrorMessage = EndReasonMessages[e.EndReason];
      this.LeaveSession();
    };
    this.options.OnSessionStarted(session);
  }

  /** Host: keeps an invite ready, so it can be copied as soon as it's asked for. */
  private prepareInvite() {
    const session = this.Session;
    if (!session?.IsHost || this.nextInvite || this.preparingInvite)
      return;
    this.preparingInvite = true;
    session.CreateInvite()
      .then((code) => {
        if (this.Session === session) {
          this.nextInvite = code;
          this.nextInviteIsPublic = session.HasPublicAddress;
        }
      })
      .catch((e) => { this.ErrorMessage = ExceptionToString(e); })
      .finally(() => { this.preparingInvite = false; });
  }

  /** Host: copies a link to this page that admits one player, and prepares the next. */
  CopyInviteLink() {
    if (!this.nextInvite) {
      this.ShowStatusMessage("Preparing an invite, try again in a moment.");
      return;
    }
    const link = `${location.origin}${location.pathname}#join=${this.nextInvite}`;
    this.CopyToClipboard(link, "Invite link", this.nextInviteIsPublic
      ? "Send it to the other player: they'll connect when they open it."
      : NoPublicAddress);
    // Each invite admits one player; get the next one ready.
    this.nextInvite = null;
    this.prepareInvite();
  }

  /** Joining: copies the reply code for the host to paste. */
  CopyReplyCode() {
    if (this.Session?.ReplyCode)
      this.CopyToClipboard(this.Session.ReplyCode, "Reply code", this.Session.HasPublicAddress
        ? "Send it to the host now, and ask them to paste it straight away."
        : NoPublicAddress);
  }

  /** The paste buttons: reads the clipboard (the browser may ask first). */
  PasteFromClipboard() {
    navigator.clipboard.readText().then((text) => {
      if (text.trim())
        this.OnPaste(text);
      else
        this.ShowStatusMessage("The clipboard is empty.");
    }).catch(() => {
      this.ShowStatusMessage("Couldn't read the clipboard. Try pasting with Ctrl+V.");
    });
  }

  /**
   * Handles pasted text: an invite link when not in a session, or a reply
   * code while hosting.
   */
  OnPaste(text: string) {
    const session = this.Session;
    if (!session) {
      this.JoinSession(text);
      return;
    }
    if (!session.IsHost) {
      this.ShowStatusMessage("Only the host can add players.");
      return;
    }
    session.AcceptReply(text)
      .then(({ connected }) => this.watchConnection(session, connected))
      .catch((e) => this.ShowStatusMessage(ExceptionToString(e)));
  }

  /** Host: reports on a player connecting, from a pasted or relayed reply. */
  private watchConnection(session: NetworkSession, connected: Promise<boolean>) {
    this.ShowStatusMessage("A player is connecting...");
    void connected.then((open) => {
      if (!open && this.Session === session)
        this.ShowStatusMessage("Couldn't connect to that player yet. They'll try again by themselves; "
          + "if it keeps failing, your two networks don't allow direct connections.");
    });
  }

  /** Copies text for the player to send to someone else. */
  CopyToClipboard(text: string, what: string, advice = "Send it to the other player.") {
    navigator.clipboard.writeText(text).then(() => {
      this.ShowStatusMessage(`${what} copied. ${advice}`);
    }).catch(() => {
      this.ShowStatusMessage(`Couldn't copy the ${what.toLowerCase()}: clipboard access was blocked.`);
    });
  }

  /** Copies the full connection report (NetworkSession.DiagnosticsReport), for whoever's helping. */
  CopyConnectionDetails() {
    const session = this.Session;
    if (!session)
      return;
    // Clipboard writes need the click's user activation: hand over a promise, where the browser takes one.
    const report = session.DiagnosticsReport();
    const done = () => this.ShowStatusMessage("Connection details copied. Paste them to whoever's helping you.");
    const failed = () => this.ShowStatusMessage("Couldn't copy the connection details: clipboard access was blocked.");
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write)
      navigator.clipboard.write([new ClipboardItem({ 'text/plain': report.then((text) => new Blob([text], { type: 'text/plain' })) })]).then(done)
        .catch(() => report.then((text) => navigator.clipboard.writeText(text)).then(done, failed));
    else
      void report.then((text) => navigator.clipboard.writeText(text)).then(done, failed);
  }

  /**
   * On-screen buttons for the current session: invite and reply-code
   * handling, and leaving. Empty when not in a session.
   * @param shortcutHint Formats a keyboard shortcut for a label (or hides it on touch screens).
   */
  SessionButtons(shortcutHint: (key: string) => string): OnScreenButton[] {
    const session = this.Session;
    if (!session)
      return [];
    // Hosting, or joining until connected: what this side found, and how any connecting went.
    const details = session.IsHost || !session.IsConnected ? [{ label: 'Copy connection details', onPress: () => this.CopyConnectionDetails() }] : [];
    if (session.IsHost)
      return [
        { label: `Copy invite link${shortcutHint('I')}`, onPress: () => this.CopyInviteLink() },
        { label: `Paste reply code${shortcutHint('Ctrl+V')}`, onPress: () => this.PasteFromClipboard() },
        ...details,
        { label: `Leave${shortcutHint('Esc')}`, onPress: () => this.LeaveSession() },
      ];
    if (!session.IsConnected)
      return [
        // Only when there's one to copy: joining through the relays, there isn't, unless they can't reach the host.
        ...(session.ReplyCode ? [{ label: `Copy reply code${shortcutHint('C')}`, onPress: () => this.CopyReplyCode() }] : []),
        ...details,
        { label: `Cancel${shortcutHint('Esc')}`, onPress: () => this.LeaveSession() },
      ];
    return [{ label: `Leave${shortcutHint('Esc')}`, onPress: () => this.LeaveSession() }];
  }

  /**
   * Keyboard shortcuts for the SessionButtons: I copies an invite (host),
   * C copies the reply code (joining), Esc or Back leaves. Call in Update
   * while in a session. Returns false if the player left.
   */
  UpdateSessionShortcuts(input: InputState) {
    const session = this.Session;
    if (!session)
      return false;
    if (input.IsNewPress('Escape', Buttons.Back)) {
      this.LeaveSession();
      return false;
    }
    if (session.IsHost && input.IsNewKeyPress('KeyI'))
      this.CopyInviteLink();
    if (!session.IsHost && input.IsNewKeyPress('KeyC'))
      this.CopyReplyCode();
    return true;
  }
}
