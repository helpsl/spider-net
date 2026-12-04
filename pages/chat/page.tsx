import './chat.scss';

const sectionStyle = { maxWidth: 800, margin: '0 auto' } as const;

/** Emoji offered by the picker. */
const Emoji = ['😀', '😂', '🙂', '😉', '😍', '🤔', '😮', '😢', '😡', '👍', '👎', '👏', '🙏', '💪', '🎉', '❤️', '🔥', '✨', '✅', '❌', '👀', '🤝', '☕', '🍕', '🐱', '🐶', '🌍', '🚀', '💡', '🎮', '🎵', '📎'];

export function Page() {
  return <>
    <article className="chat" id="chat" style={{ viewTransitionName: 'project-chat' }}>
      <section id="chat-lobby" className="chat-lobby surface2">
        <h1>Chat</h1>
        <p>
          A group chat that runs between your browsers: messages, files, voice, video and
          screen sharing, with no server in the middle.
        </p>
        <p id="chat-insecure" className="chat-warning" hidden>
          Chat needs a secure connection for its encryption. Open this page over https.
        </p>
        <form id="chat-lobby-form" className="chat-lobby-form">
          <label htmlFor="chat-name">Your name</label>
          <input id="chat-name" name="name" type="text" maxLength={40} autocomplete="nickname" required />
          <label htmlFor="chat-code">Invite link <span className="text2">(to join someone else&apos;s room)</span></label>
          <input id="chat-code" name="code" type="text" spellcheck={false} autocomplete="off" placeholder="Paste an invite link or code" />
          <div className="chat-row">
            <button id="chat-start" type="button" className="chat-primary">Start a room</button>
            <button id="chat-join" type="submit">Join</button>
          </div>
        </form>
        <p id="chat-lobby-status" role="status" className="chat-status"></p>
      </section>

      <section id="chat-room" className="chat-room surface2" hidden aria-label="Chat room">
        <header className="chat-bar">
          <h2 id="chat-title" className="chat-title">Room</h2>
          <div className="chat-tools" role="toolbar" aria-label="Room">
            <button id="chat-invite" type="button" aria-expanded="false" aria-controls="chat-invite-panel">Invite</button>
            <button id="chat-mic" type="button" aria-pressed="false">Mic</button>
            <button id="chat-camera" type="button" aria-pressed="false">Camera</button>
            <button id="chat-screen" type="button" aria-pressed="false">Share screen</button>
            <button id="chat-relay" type="button" aria-expanded="false" aria-controls="chat-relay-panel">Relay…</button>
            <button id="chat-leave" type="button">Leave</button>
          </div>
        </header>

        <div id="chat-invite-panel" className="chat-panel surface3" hidden>
          <div id="chat-host-invite">
            <label htmlFor="chat-invite-link">Invite link: send it to one person</label>
            <div className="chat-row">
              <input id="chat-invite-link" type="text" readOnly spellcheck={false} />
              <button id="chat-invite-copy" type="button">Copy</button>
              <button id="chat-invite-new" type="button">New link</button>
            </div>
            <label htmlFor="chat-reply-paste">If they can&apos;t connect: paste the reply code they send back</label>
            <div className="chat-row">
              <input id="chat-reply-paste" type="text" spellcheck={false} autocomplete="off" />
              <button id="chat-reply-accept" type="button">Accept</button>
            </div>
          </div>
          <p id="chat-guest-invite" hidden>
            Only the host can invite people. If the host leaves, whoever joined next takes over.
          </p>
        </div>

        <div id="chat-relay-panel" className="chat-panel surface3" hidden>
          <label htmlFor="chat-relay-via">Send my voice, video and screen</label>
          <select id="chat-relay-via">
            <option value="">Straight to everyone I&apos;m connected to</option>
          </select>
          <p id="chat-relay-warning" className="chat-warning" role="status" hidden></p>
          <p className="text2">
            For a connection that can&apos;t send to everyone at once: one person receives it and passes
            it on to everyone else. To pass it on they have to decode it, so unlike messages, they can
            see and hear it.
          </p>
        </div>

        <div id="chat-reply-panel" className="chat-panel surface3" hidden>
          <label htmlFor="chat-reply-code">Not connected yet? Send this reply code to whoever invited you</label>
          <div className="chat-row">
            <input id="chat-reply-code" type="text" readOnly spellcheck={false} />
            <button id="chat-reply-copy" type="button">Copy</button>
          </div>
        </div>

        <div className="chat-main">
          <div className="chat-conversation">
            <div id="chat-media" className="chat-media" aria-label="Video" hidden></div>
            <ol id="chat-log" className="chat-log" role="log" aria-live="polite" aria-label="Messages"></ol>
          </div>
          <aside className="chat-people surface1" aria-labelledby="chat-people-title">
            <h3 id="chat-people-title">People</h3>
            <ul id="chat-people"></ul>
          </aside>
        </div>

        <form id="chat-composer" className="chat-composer">
          <div className="chat-row">
            <label htmlFor="chat-to">To</label>
            <select id="chat-to">
              <option value="">Everyone</option>
            </select>
            <button id="chat-route-toggle" type="button" aria-expanded="false" aria-controls="chat-route">Route…</button>
          </div>
          <div id="chat-route" className="chat-panel surface3" hidden>
            <p id="chat-route-help">
              Pick who passes a private message along, in order; the last person is who it&apos;s for,
              and only they can read it. Each person only learns who to pass it to next.
            </p>
            <p>Route: <span id="chat-route-hops" aria-live="polite">none</span></p>
            <div id="chat-route-people" className="chat-row" role="group" aria-labelledby="chat-route-help"></div>
            <button id="chat-route-clear" type="button">Clear route</button>
          </div>
          <div className="chat-row chat-input-row">
            <textarea id="chat-text" rows={2} maxLength={4000} aria-label="Message" placeholder="Message"></textarea>
            <button id="chat-emoji-toggle" type="button" aria-expanded="false" aria-controls="chat-emoji" aria-label="Emoji">🙂</button>
            <label className="chat-attach" title="Share a file">
              <span className="chat-visually-hidden">Share a file</span>
              <input id="chat-file" type="file" />
              📎
            </label>
            <button id="chat-send" type="submit" className="chat-primary">Send</button>
          </div>
          <div id="chat-emoji" className="chat-emoji surface3" hidden role="group" aria-label="Emoji">
            {Emoji.map((e) => <button type="button" data-emoji={e} aria-label={e}>{e}</button>)}
          </div>
        </form>
      </section>
    </article>

    <section style={sectionStyle}>
      <h2>How it works</h2>
      <p>
        Start a room, then send someone an invite link. When they open it, their browser connects
        straight to yours over WebRTC, then to everyone else in the room. Each invite link is for one
        person; make a new one for the next. Up to 16 people can be in a room.
      </p>
      <p>
        Everything anyone says is signed by them. When two people can&apos;t connect directly, the
        others pass their messages along, and the signature means nobody in between can change a
        message or pretend to be someone else. Next to each name is a safety code: if it matches
        what that person sees for themselves, you&apos;re talking to them and not someone in between.
      </p>

      <h2>Private messages and routes</h2>
      <p>
        Choose someone under <em>To</em> to send them a private message. If you aren&apos;t connected to
        them directly, it goes through others, sealed so only they can read it. With <em>Route</em>,
        you pick who carries it, in order: it&apos;s sealed in layers, one per person, and each can
        open only theirs, which says only who to pass it to. Nobody confirms delivery.
      </p>

      <h2>Files, voice and video</h2>
      <p>
        Shared files aren&apos;t sent until someone chooses to download them, and then in pieces, each
        checked against the sharer&apos;s signed fingerprint of it. Anyone who has downloaded a file can
        pass it on. Files can be up to 200 MB. Voice, video and screen sharing go to the people you&apos;re
        connected to directly, or, with <em>Relay</em>, to one person who passes them on to everyone else.
        That person can see and hear what they pass on, and the others see whose it is only on their word.
      </p>

      <h2>Network and privacy</h2>
      <p>
        Messages, files and media go between browsers, encrypted. To find a route between
        different networks, browsers ask Google&apos;s and Cloudflare&apos;s public STUN servers for their
        public address, so those servers see your IP address, as does everyone you connect to.
        Invite links pass connection details through public MQTT brokers, encrypted with a key only
        the link holds; the brokers see your IP address but not what&apos;s sent. Nothing is stored:
        leave or close the page and the room is gone for you. There&apos;s no relay server: someone
        who can reach the host but not everyone else still gets every message, passed on by the
        others, but someone whose network blocks every direct connection can&apos;t join.
      </p>
    </section>
  </>;
}
