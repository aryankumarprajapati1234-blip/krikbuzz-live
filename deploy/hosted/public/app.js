import { makeDevice, bindDevice } from './device.js';
const device = makeDevice();
const $ = (id) => document.getElementById(id);
bindDevice(device, $('enableModel'), $('deviceStatus'));
const icon = (name, css = '') =>
  '<svg aria-hidden="true" class="' + css + '"><use href="/icons.svg#' + name + '"/></svg>';
const escape = (text) => String(text).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const replace = (id, html) => {
  if ($(id).innerHTML !== html) $(id).innerHTML = html;
};
const time = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const names = { IND: 'India', AUS: 'Australia' };
const apiRoot = '/api/matches/demo';
const stored = (key, fallback = null) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};
const save = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
};
let match,
  balls = [],
  messages = [],
  ranks = [],
  mine = [],
  summaries = [],
  config = false;
let tab = 'feed',
  highlights = false,
  limit = 12,
  live = false,
  retry,
  ws,
  backoff = 500,
  noticeTimer;
let account = stored('fan'),
  alerts = stored('alerts', false),
  dark = stored('dark', false);
document.querySelectorAll('[data-icon]').forEach((el) => {
  el.outerHTML = icon(el.dataset.icon);
});

async function api(path, body) {
  const res = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(account ? { Authorization: 'Bearer ' + account.token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(body && (path.endsWith('/ask') || path.endsWith('/chat')) ? 24000 : 9500),
  });
  if (res.status === 204) return;
  const data = await res.json();
  if (!res.ok) {
    if (res.status === 401 && account) setUser(null);
    throw new Error(data.error || 'Please try again.');
  }
  return data;
}
function notify(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => ($('toast').hidden = true), 3800);
}
function preferences() {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $('theme').innerHTML = icon(dark ? 'sun' : 'moon');
  $('theme').setAttribute('aria-pressed', String(dark));
  $('alerts').setAttribute('aria-pressed', String(alerts));
  $('alerts').innerHTML = icon(alerts ? 'bell-ring' : 'bell');
}
preferences();
$('theme').onclick = () => {
  dark = !dark;
  save('dark', dark);
  preferences();
};
$('alerts').onclick = async () => {
  if (!alerts) {
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !window.isSecureContext)
      return notify('Wicket alerts need browser notification support and HTTPS.');
    if ((await Notification.requestPermission()) !== 'granted')
      return notify('Notifications are off in browser settings.');
  }
  alerts = !alerts;
  save('alerts', alerts);
  preferences();
  notify(alerts ? 'Wicket alerts on while the match is open.' : 'Wicket alerts off.');
};
async function wicket(b) {
  if (!alerts || !navigator.serviceWorker) return;
  const registration = await navigator.serviceWorker.ready;
  await registration
    .showNotification('Wicket! ' + b.team + ' ' + b.score.runs + '/' + b.score.wickets, {
      body: b.commentary,
      icon: '/icon192.png',
      tag: 'wicket-' + b.seq,
    })
    .catch(() => {});
}
function chip(val) {
  const sound = { W: 'Wicket', Wd: 'Wide', Nb: 'No-ball', '-': 'Yet to bowl', 0: 'Dot ball' };
  return (
    '<span class="chip" data-val="' +
    val +
    '" aria-label="' +
    (sound[val] || val + (val === '1' ? ' run' : ' runs')) +
    '">' +
    (val === '-' ? '' : val) +
    '</span>'
  );
}
function displayScore(c) {
  return c
    ? c.runs + '/' + c.wickets + '<small>(' + c.overs + ')</small>'
    : '<span class="waiting">Yet to bat</span>';
}
function renderScore() {
  if (!match) return;
  const m = match,
    c = m.cards.at(-1);
  replace('indScore', displayScore(m.cards[0]));
  replace('ausScore', displayScore(m.cards[1]));
  $('indBat').hidden = c.bat !== 'IND' || c.finished;
  $('ausBat').hidden = c.bat !== 'AUS' || c.finished;
  $('inning').textContent = (m.innings === 1 ? '1st' : '2nd') + ' innings';
  const left = 120 - c.legalBalls,
    need = m.cards[0].runs + 1 - c.runs;
  const msg =
    m.result ||
    (m.innings === 2
      ? 'Australia need ' + need + ' runs from ' + left + ' balls'
      : c.finished
        ? 'Innings break · Australia need ' + (c.runs + 1) + ' to win'
        : 'India batting first  ·  ' + left + ' balls remaining');
  $('situation').textContent = msg + (c.freeHit && !c.finished ? ' · Free hit' : '');
  $('rate').textContent = c.runRate.toFixed(2);
  $('paceLabel').textContent = m.innings === 1 ? 'Projected' : 'Required rate';
  $('pace').textContent = c.finished
    ? '—'
    : m.innings === 1
      ? c.legalBalls
        ? Math.round((c.runs * 120) / c.legalBalls)
        : '—'
      : ((6 * need) / left).toFixed(2);
  $('overTitle').textContent = 'Over ' + m.over;
  replace(
    'chips',
    c.thisOver.map(chip).join('') +
      Array(6 - c.thisOver.filter((v) => !['Wd', 'Nb'].includes(v)).length)
        .fill(chip('-'))
        .join(''),
  );
  $('chips').scrollLeft = $('chips').scrollWidth;
  $('overTotal').textContent = c.overRuns + ' run' + (c.overRuns === 1 ? '' : 's');
  const label = c.bat + ' ' + c.runs + ' for ' + c.wickets + ' in ' + c.overs + ' overs';
  if ($('liveScore').textContent !== label) $('liveScore').textContent = label;
  document.title = c.bat + ' ' + c.runs + '/' + c.wickets + ' (' + c.overs + ') · Krikbuzz Live';
}
function renderFeed() {
  const list = balls.filter((b) => !highlights || b.wicket || b.batRuns >= 4);
  const html = list
    .slice(0, limit)
    .map((b) => {
      const end =
        b.overComplete || b.inningsEnd
          ? '<div class="overEnd"><span>' +
            (b.inningsEnd ? 'End of innings ' + b.innings : 'End of over ' + b.over) +
            ' · ' +
            b.overRuns +
            ' runs</span><b>' +
            b.team +
            ' ' +
            b.score.runs +
            '/' +
            b.score.wickets +
            '</b></div>'
          : '';
      return (
        end +
        '<article class="delivery"><time>' +
        b.label +
        '</time>' +
        chip(b.outcome) +
        '<div><strong>' +
        escape(b.bowler) +
        ' to ' +
        escape(b.batter) +
        '</strong><p>' +
        (b.commentarySource === 'model' ? icon('sparkles', 'ai') : '') +
        escape(b.commentary + (b.deviceEnding ? ' ' + b.deviceEnding : '')) +
        '</p></div></article>'
      );
    })
    .join('');
  replace(
    'feedList',
    html ||
      '<p class="empty">' +
        (highlights ? 'Wickets and boundaries will appear here.' : 'Waiting for the first ball…') +
        '</p>',
  );
  $('more').hidden = limit >= list.length;
}
function table(head, rows) {
  return (
    '<table><thead><tr>' +
    head.map((h) => '<th scope="col">' + h + '</th>').join('') +
    '</tr></thead><tbody>' +
    rows.map((r) => '<tr>' + r.map((x) => '<td>' + escape(x) + '</td>').join('') + '</tr>').join('') +
    '</tbody></table>'
  );
}
function renderCard() {
  const html = match.cards
    .slice()
    .reverse()
    .map((c) => {
      const bat = c.batters.filter((b, i) => b.balls || [c.striker, c.nonStriker].includes(i));
      const bowl = c.bowlers.filter((b) => b.deliveries);
      return (
        '<div class="feedTop"><h2>' +
        names[c.bat] +
        ' · ' +
        c.runs +
        '/' +
        c.wickets +
        '</h2><small>' +
        c.overs +
        ' overs</small></div>' +
        table(
          ['Batting', 'R', 'B', '4s', '6s', 'SR'],
          bat.map((b) => [
            b.name + (b === c.batters[c.striker] && !c.finished ? ' *' : b.out ? ' (out)' : ''),
            b.runs,
            b.balls,
            b.fours,
            b.sixes,
            b.balls ? ((b.runs * 100) / b.balls).toFixed(1) : '—',
          ]),
        ) +
        '<small>Extras ' +
        c.extras +
        ' · Run rate ' +
        c.runRate.toFixed(2) +
        '</small>' +
        table(
          ['Bowling', 'O', 'R', 'W', 'Econ'],
          bowl.map((b) => [
            b.name,
            Math.floor(b.balls / 6) + '.' + (b.balls % 6),
            b.runs,
            b.wickets,
            b.balls ? ((b.runs * 6) / b.balls).toFixed(2) : '—',
          ]),
        )
      );
    })
    .join('');
  replace('card', html);
}
function renderRanks() {
  replace(
    'ranks',
    '<div class="feedTop"><h2>Leaderboard</h2><small>Match ' +
      match.round +
      '</small></div>' +
      (ranks.length
        ? table(
            ['Fan', 'Overs', 'Exact', 'Pts'],
            ranks.map((r) => [
              r.rank + '. ' + r.name + (r.userId === account?.user.id ? ' (you)' : ''),
              r.played,
              r.correct,
              r.points,
            ]),
          )
        : '<p class="empty">Standings appear when a predicted over ends.</p>') +
      (mine.length
        ? '<h3>Your predictions</h3>' +
          table(
            ['Innings · Over', 'Pick', 'Actual', 'Pts'],
            mine.map((p) => [p.innings + ' · ' + p.over, p.bucket, p.actual ?? 'Pending', p.points ?? '—']),
          )
        : ''),
  );
}
function renderChat(force = false) {
  const box = $('messages'),
    bottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
  replace(
    'messages',
    messages
      .map(
        (m) =>
          '<div class="msg"><span class="avatar">' +
          escape(m.name[0].toUpperCase()) +
          '</span><div><strong>' +
          escape(m.name) +
          '</strong><time>' +
          time(m.time) +
          '</time><p>' +
          escape(m.text) +
          '</p></div></div>',
      )
      .join('') || '<p class="empty">Be the first to say something about the match.</p>',
  );
  if (bottom || force) box.scrollTop = box.scrollHeight;
  $('chatStatus').textContent = account
    ? 'Keep it respectful. Up to 5 messages every 10 seconds.'
    : 'Sign in to post a message.';
}
function renderPicks() {
  if (!match) return;
  const next = match.nextPrediction;
  const existing =
    next && mine.find((p) => p.round === next.round && p.innings === next.innings && p.over === next.over);
  $('pickTitle').textContent = next ? 'Predict over ' + next.over : 'Predictions closed';
  $('prompt').textContent = next
    ? 'How many runs will ' + (next.innings === 1 ? 'India' : 'Australia') + ' score?'
    : 'The next match starts shortly.';
  document.querySelectorAll('[data-pick]').forEach((btn) => {
    btn.disabled = !!existing || !next || !live;
    btn.classList.toggle('selected', existing?.bucket === btn.dataset.pick);
    btn.setAttribute('aria-pressed', String(existing?.bucket === btn.dataset.pick));
  });
  replace(
    'pickHint',
    !next
      ? 'Your points are on the leaderboard.'
      : !live
        ? 'Waiting for live updates…'
        : existing
          ? 'Saved · ' + existing.bucket + ' runs in over ' + next.over
          : !account
            ? '<button id="signPick">Sign in</button> to predict · 10 pts for an exact pick.'
            : 'Locks on the first delivery · 10 pts for an exact pick.',
  );
}
function renderSummary() {
  const items = summaries.filter((x) => x.round === match?.round);
  $('summary').hidden = !items.length;
  replace(
    'summary',
    '<h2>Innings highlights</h2>' +
      items
        .map(
          (s) =>
            '<h3>' +
            names[match.cards[s.innings - 1].bat] +
            ' · ' +
            (s.source === 'model' ? 'AI picks' : 'Key stats') +
            '</h3><ul>' +
            s.highlights.map((t) => '<li>' + escape(t) + '</li>').join('') +
            '</ul>',
        )
        .join(''),
  );
}
function render() {
  if (!match) return;
  renderScore();
  renderPicks();
  renderSummary();
  if (tab === 'feed') renderFeed();
  if (tab === 'card') renderCard();
  if (tab === 'ranks') renderRanks();
  $('aiLabel').textContent = config ? 'Match AI' : 'Stats';
  $('moderation').textContent = config ? 'AI moderated' : 'Rule filter';
  $('mode').textContent = config
    ? 'Trained cricket models · Verified match facts'
    : 'Answers from the scorecard';
  save('score-v1', { match, balls, summaries });
}
$('tabs').onclick = (e) => {
  const button = e.target.closest('[data-tab]');
  if (!button || !match) return;
  tab = button.dataset.tab;
  document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
  document.querySelectorAll('.tab').forEach((el) => (el.hidden = el.id !== tab));
  if (tab === 'chat') {
    $('unread').hidden = true;
    renderChat(true);
  }
  render();
};
$('filter').onclick = () => {
  highlights = !highlights;
  $('filter').setAttribute('aria-pressed', String(highlights));
  limit = 12;
  renderFeed();
};
$('more').onclick = () => {
  limit += 12;
  renderFeed();
};
const modal = $('modal');
function dialog(title, html) {
  $('dialogTitle').textContent = title;
  $('dialogBody').innerHTML = html;
  if (!modal.open) modal.showModal();
}
modal.querySelector('.close').onclick = () => modal.close();
$('rules').onclick = () =>
  dialog(
    'How to score',
    '<p>Pick one run range for the next over. The first delivery locks it, even a wide or no-ball.</p><p>Get <b>10 points</b> for the correct range, <b>3</b> for a neighbouring range, and <b>0</b> otherwise.</p><p>Extras count. A shortened final over uses its actual runs. Points reset with every new match and have no cash value.</p>',
  );
function setUser(value) {
  account = value;
  save('fan', value);
  mine = [];
  $('identity').innerHTML =
    icon('user-round') + '<span>' + escape(value ? value.user.name : 'Sign in') + '</span>';
  if (value) refreshMine();
  renderPicks();
  if (tab === 'chat') renderChat();
  if (tab === 'ranks') renderRanks();
}
async function refreshMine() {
  if (!account) return;
  const user = account;
  try {
    const data = await api(apiRoot + '/predictions');
    if (account === user) {
      mine = data.predictions;
      renderPicks();
      if (tab === 'ranks' && match) renderRanks();
    }
  } catch (e) {
    if (account) notify(e.message);
  }
}
function signUp(create = false) {
  dialog(
    create ? 'Create account' : 'Sign in',
    '<form id="auth"><p class="hint">Demo account · Use a test email and a unique password. Your display name is public.</p>' +
      (create ? '<label>Name<input name="name" autocomplete="name" maxlength="40" required></label>' : '') +
      '<label>Email<input type="email" name="email" autocomplete="email" required></label><label>Password<input type="password" name="password" minlength="8" maxlength="128" placeholder="At least 8 characters" autocomplete="' +
      (create ? 'new' : 'current') +
      '-password" required></label>' +
      '<p id="authError" role="alert"></p><button class="primary">' +
      (create ? 'Create account' : 'Sign in') +
      '</button></form><button id="switch" class="quiet">' +
      (create ? 'Already a fan? Sign in' : 'New here? Create an account') +
      '</button>',
  );
  $('auth').querySelector('input').focus();
  $('switch').onclick = () => signUp(!create);
  $('auth').onsubmit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget,
      btn = form.querySelector('button');
    btn.disabled = true;
    try {
      const data = await api(
        '/api/auth/' + (create ? 'signup' : 'login'),
        Object.fromEntries(new FormData(form)),
      );
      setUser(data);
      modal.close();
      notify('Signed in as ' + data.user.name);
    } catch (err) {
      form.querySelector('#authError').textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  };
}
$('identity').onclick = () => {
  if (!account) return signUp();
  dialog(
    'Your account',
    '<p>' +
      escape(account.user.name) +
      ' · ' +
      escape(account.user.role) +
      '</p><p>' +
      escape(account.user.email) +
      '</p><button id="logout" class="primary">Sign out</button>',
  );
  $('logout').onclick = async () => {
    try {
      await api('/api/auth/logout', {});
    } catch {}
    setUser(null);
    modal.close();
  };
};
$('pickHint').onclick = (e) => {
  if (e.target.id === 'signPick') signUp();
};
$('picks').onclick = async (e) => {
  const btn = e.target.closest('[data-pick]');
  if (!btn) return;
  if (!account) return signUp();
  const pick = { ...match.nextPrediction, bucket: btn.dataset.pick };
  try {
    const { prediction } = await api(apiRoot + '/predictions', pick);
    mine.unshift(prediction);
    renderPicks();
    if (tab === 'ranks') renderRanks();
  } catch (err) {
    notify(err.message);
    refreshMine();
  }
};
$('chatForm').onsubmit = async (e) => {
  e.preventDefault();
  if (!account) return signUp();
  const btn = e.currentTarget.querySelector('button');
  btn.disabled = true;
  try {
    const text = $('chatText').value;
    if (device.enabled() && (await device.chat(text)) === 'block') {
      $('chatStatus').textContent = 'Device AI flagged this message. Please keep chat respectful.';
      return;
    }
    const { message } = await api(apiRoot + '/chat', { text });
    addMessage(message);
    $('chatText').value = '';
    renderChat(true);
  } catch (err) {
    $('chatStatus').textContent = err.message;
  } finally {
    btn.disabled = false;
  }
};
function addMessage(message) {
  if (messages.some((m) => m.id === message.id)) return;
  messages = [...messages, message].sort((a, b) => a.id - b.id).slice(-60);
  if (tab === 'chat') renderChat();
  else $('unread').hidden = false;
}
$('suggestions').onclick = (e) => {
  if (e.target.tagName === 'BUTTON') {
    $('question').value = e.target.textContent;
    $('askForm').requestSubmit();
  }
};
$('askForm').onsubmit = async (e) => {
  e.preventDefault();
  const q = $('question').value.trim(),
    btn = e.currentTarget.querySelector('.primary');
  if (!q || btn.disabled) return;
  btn.disabled = true;
  $('answers').textContent = 'Checking the scorecard…';
  try {
    const deviceIntent = device.enabled() ? await device.intent(q) : undefined;
    const a = await api(apiRoot + '/ask', { question: q, deviceIntent });
    $('answers').innerHTML =
      '<strong>' +
      escape(q) +
      '</strong>' +
      escape(a.answer) +
      '<small>' +
      (a.deviceConfirmed
        ? 'Device + server AI · '
        : a.source === 'model'
          ? 'Server AI · '
          : a.source === 'records'
            ? 'Scorecard · '
            : '') +
      'Through delivery #' +
      a.seq +
      '</small>';
    $('question').value = '';
  } catch (err) {
    $('answers').textContent = err.message;
  } finally {
    btn.disabled = false;
  }
};
$('askShortcut').onclick = () => {
  $('question').focus();
  $('askForm').scrollIntoView({ block: 'center' });
};
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
$('voice').hidden = !Speech;
$('voice').onclick = () => {
  const mic = new Speech();
  mic.lang = 'en-IN';
  mic.onstart = () => {
    $('voice').disabled = true;
    $('answers').textContent = 'Listening…';
  };
  mic.onresult = (e) => {
    $('question').value = e.results[0][0].transcript;
    $('askForm').requestSubmit();
  };
  mic.onerror = () => {
    $('answers').textContent = 'Voice unavailable. Type a question instead.';
  };
  mic.onend = () => {
    $('voice').disabled = false;
  };
  try {
    mic.start();
  } catch {
    notify('Voice input is unavailable.');
  }
};

function connection(on) {
  live = on;
  $('status').textContent = on ? 'Live' : navigator.onLine ? 'Syncing' : 'Offline';
  $('status').classList.toggle('on', on);
  $('connection').hidden = on;
  $('connection').textContent =
    (navigator.onLine ? 'Reconnecting…' : 'Offline.') +
    (match?.updatedAt ? ' Last score saved at ' + time(match.updatedAt) + '.' : ' Waiting for a score.');
  renderPicks();
}
async function refreshExtras() {
  try {
    const data = await api(apiRoot);
    config = data.aiConfigured;
    const combined = new Map([...data.chat, ...messages].map((m) => [m.id, m]));
    messages = [...combined.values()].sort((a, b) => a.id - b.id).slice(-60);
    if (match.round === data.match.round) {
      summaries = data.summaries;
      ranks = data.leaderboard;
      const bySeq = new Map(data.balls.map((b) => [b.seq, b]));
      balls = balls.map((b) => (bySeq.get(b.seq)?.commentarySource === 'model' ? bySeq.get(b.seq) : b));
    }
    if (tab === 'chat') renderChat();
    render();
    refreshMine();
  } catch {}
}
function schedule() {
  connection(false);
  clearTimeout(retry);
  retry = setTimeout(start, backoff);
  backoff = Math.min(8000, backoff * 2);
}
let seq = 0;
let lastContact = Date.now();
// Some mobile networks silently discard an idle connection without a close frame.
setInterval(() => {
  if (live && Date.now() - lastContact > 10000 && ws?.readyState === 1) {
    const stale = ws;
    ws = null;
    stale.onmessage = null;
    stale.close();
    schedule();
  }
}, 2500);
async function addContext(b) {
  if (!device.enabled() || document.hidden) return;
  const ending = await device.caption(b);
  if (ending && balls.includes(b)) {
    b.deviceEnding = ending;
    if (tab === 'feed') renderFeed();
  }
}
function receive(e) {
  const event = JSON.parse(e.data);
  if (event.type === 'ball' || event.type === 'snapshot') lastContact = Date.now();
  if (event.type === 'snapshot') {
    if (event.match.seq !== seq) return ws.close();
    match = event.match;
    $('status').title = 'Live updates over WebSocket';
    backoff = 500;
    connection(true);
    render();
    refreshExtras();
  } else if (event.type === 'ball') {
    if (event.seq <= seq) return;
    if (event.seq !== seq + 1) return ws.close();
    seq = event.seq;
    if (event.round !== match.round && balls[0]?.round !== event.round) {
      mine = [];
      balls = [];
      ranks = [];
      summaries = [];
    }
    balls = [event, ...balls].slice(0, 80);
    const next = event.match;
    delete event.match;
    if (next) {
      match = next;
      render();
    }
    if (live && next) addContext(event);
    if (live && event.wicket) wicket(event);
    if (live && (event.overComplete || event.inningsEnd)) refreshMine();
  } else if (event.type === 'commentary') {
    const b = balls.find((b) => b.seq === event.seq);
    if (b) {
      b.commentary = event.commentary;
      b.commentarySource = event.commentarySource;
      if (tab === 'feed') renderFeed();
    }
  } else if (event.type === 'chat') addMessage(event.message);
  else if (event.type === 'leaderboard' && event.round === match.round) {
    ranks = event.leaderboard;
    if (tab === 'ranks') renderRanks();
  } else if (event.type === 'summary') {
    summaries = event.summaries;
    renderSummary();
  }
}
let starting = false;
async function start() {
  clearTimeout(retry);
  if (starting || (ws && ws.readyState < 2)) return;
  starting = true;
  try {
    if (!match || !seq) {
      const data = await api(apiRoot);
      match = data.match;
      seq = match.seq;
      balls = data.balls.filter((b) => b.round === match.round);
      messages = data.chat;
      ranks = data.leaderboard;
      summaries = data.summaries;
      config = data.aiConfigured;
      render();
    }
    const socket = new WebSocket(
      (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws?matchId=demo&since=' + seq,
    );
    ws = socket;
    let receivedSnapshot = false;
    socket.onmessage = (event) => {
      receivedSnapshot = true;
      if (socket === ws) receive(event);
    };
    const timeout = setTimeout(() => {
      if (!receivedSnapshot && socket.readyState < 2) socket.close();
    }, 12000);

    socket.onclose = () => {
      clearTimeout(timeout);
      if (socket !== ws) return;
      if (!receivedSnapshot && navigator.onLine && match) {
        ws = null;
        return followHTTP();
      }
      if (backoff >= 4000 && navigator.onLine) {
        // A fresh database may have a lower watermark after a development reset.
        api(apiRoot)
          .then((d) => {
            if (ws === socket && d.match.seq < seq) seq = 0;
          })
          .catch(() => {});
      }
      schedule();
    };
  } catch {
    schedule();
  } finally {
    starting = false;
  }
}
// Some networks strip upgrades. Keep the same cursor and retry the socket periodically.
let followTimer,
  following = false,
  retrySocketAt = 0;
async function followHTTP() {
  if (following || (ws && ws.readyState < 2)) return;
  following = true;
  clearTimeout(followTimer);
  if (!retrySocketAt) retrySocketAt = Date.now() + 60000;
  try {
    const cursor = messages.at(-1)?.id || 0;
    const d = await api(apiRoot + '/sync?since=' + seq + '&msg=' + cursor);
    if (ws && ws.readyState < 2) return;
    if (seq > d.match.seq) {
      seq = 0;
      match = null;
      return schedule();
    }
    for (const b of d.updates) {
      if (b.seq !== seq + 1) throw Error('Delivery gap');
      if (b.round !== match.round && balls[0]?.round !== b.round) {
        mine = [];
        balls = [];
        ranks = [];
        summaries = [];
      }
      seq = b.seq;
      balls = [b, ...balls].slice(0, 80);
      if (live && b.seq === d.match.seq) addContext(b);
      if (live && b.wicket) wicket(b);
    }
    if (seq === d.match.seq) {
      match = d.match;
      ranks = d.leaderboard;
      summaries = d.summaries;
      d.messages.forEach(addMessage);
      connection(true);
      $('status').title = 'Live score updates over HTTPS';
      lastContact = Date.now();
      if (d.updates.length) {
        render();
        if (d.updates.some((b) => b.overComplete || b.inningsEnd)) refreshMine();
      } else if (tab === 'ranks') renderRanks();
    }
    if (Date.now() >= retrySocketAt) {
      retrySocketAt = 0;
      followTimer = setTimeout(start, 20);
    } else followTimer = setTimeout(followHTTP, seq === d.match.seq ? 900 : 25);
  } catch {
    schedule();
  } finally {
    following = false;
  }
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
const cached = stored('score-v1');
if (cached?.match) {
  ({ match, balls, summaries } = cached);
  seq = match.seq;
  connection(false);
  render();
}
setUser(account);
start();
window.addEventListener('online', start);
window.addEventListener('offline', () => {
  ws?.close();
  connection(false);
});
