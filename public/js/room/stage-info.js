'use strict';
// The panel beside a board game: match score, captured pieces, recent moves.
// `room` is the live view of the room that room-client.js makes (roomView).
window.RoomParts = window.RoomParts || {};
window.RoomParts.stageInfo = function(room) {
  var CHESS_FIG = [{ K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙' }, { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' }];
  // The same characters as on the pieces (chinesechess.js)
  var XQ_NAME = window.traditionalPieces()
    ? [{ K: '帥', A: '仕', E: '相', H: '傌', R: '俥', C: '炮', P: '兵' }, { K: '將', A: '士', E: '象', H: '馬', R: '車', C: '砲', P: '卒' }]
    : [{ K: '帅', A: '仕', E: '相', H: '马', R: '车', C: '炮', P: '兵' }, { K: '将', A: '士', E: '象', H: '马', R: '车', C: '炮', P: '卒' }];
  var JG_FACE = ['', '🐭', '🐱', '🐶', '🐺', '🐆', '🐯', '🦁', '🐘'];
  var CN_NUM = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  var esc = window.escapeHtml;

  // Which side made move i, and the stone/piece colour class for that side
  function moveSide(m, i) {
    if (room.game === 'chess') return i % 2;
    if (m.piece && m.piece.side != null) return m.piece.side;
    if (m.player != null) return m.player;
    return m.side != null ? m.side : i % 2;
  }
  function sideClass(side) {
    if (room.game === 'chess') return side === 0 ? 'w' : 'b';
    if (room.game === 'checkers' || room.game === 'chinesechess') return side === 0 ? 'r' : 'b';
    if (room.game === 'jungle') return side === 0 ? 'r' : 'u';
    if (room.game === 'wallrace') return ['r', 'u', 'g', 'y'][side];
    if (room.game === 'connect4') return side === 0 ? 'y' : 'r';
    if (room.game === 'tictactoe') return side === 0 ? 'x' : 'o';
    return side === 0 ? 'b' : 'w'; // reversi / go9 / gomoku: player 0 plays black
  }
  function sq(p) {
    var size = (room.state && room.state.boardSize) || (room.game === 'go9' ? 9 : room.game === 'gomoku' ? 15 : 8);
    return 'ABCDEFGHJKLMNOP'.charAt(p.col) + (size - p.row);
  }
  function jgSq(i) { return 'ABCDEFG'.charAt(i % 7) + (9 - Math.floor(i / 7)); }
  // Traditional xiangqi notation, e.g. 炮二平五 / 马8进7
  function xqPieceChar(p) {
    if (!p) return '';
    if (p.hidden || p.type === '?') return '?';
    return (XQ_NAME[p.side] && XQ_NAME[p.side][p.type]) || p.type;
  }
  function xqNotation(m) {
    var side = m.piece.side, t = m.piece.type;
    var file = function(c) { return side === 0 ? CN_NUM[9 - c] : String(c + 1); };
    var dist = function(n) { return side === 0 ? CN_NUM[n] : String(n); };
    var fwd = side === 0 ? m.toRow < m.fromRow : m.toRow > m.fromRow;
    var act, val;
    if (m.toRow === m.fromRow) { act = '平'; val = file(m.toCol); }
    else {
      act = !fwd ? '退' : window.traditionalPieces() ? '進' : '进';
      var mt = (m.piece.wasHidden && m.piece.moveType) ? m.piece.moveType : t;
      val = (mt === 'H' || mt === 'E' || mt === 'A') ? file(m.toCol) : dist(Math.abs(m.toRow - m.fromRow));
    }
    return xqPieceChar(m.piece) + file(m.fromCol) + act + val;
  }
  // One move → { text, note }; text is the move itself, note a short muted detail
  function moveText(m, i) {
    var side = moveSide(m, i);
    if (m.pass) return { text: _t('side_pass'), note: '' };
    if (room.game === 'chess') {
      var san = m.san || '';
      if (/^O-O/.test(san)) return { text: san, note: '' };
      var fig = /^[KQRBN]/.test(san) ? CHESS_FIG[side][san[0]] : CHESS_FIG[side].P;
      return { fig: fig, text: /^[KQRBN]/.test(san) ? san.slice(1) : san, note: '' };
    }
    if (room.game === 'chinesechess') return { text: xqNotation(m), note: m.captured ? room.tf('side_took', xqPieceChar(m.captured)) : '' };
    if (room.game === 'checkers') return { text: sq(m.from) + ' → ' + sq(m.to), note: m.captures && m.captures.length ? room.tf('side_took_n', m.captures.length) : '' };
    if (room.game === 'jungle') return { fig: JG_FACE[Math.abs(m.piece)], text: jgSq(m.from) + ' → ' + jgSq(m.to), note: m.captured ? room.tf('side_took', JG_FACE[Math.abs(m.captured)]) : '' };
    if (room.game === 'reversi') return { text: sq(m), note: m.flips ? room.tf('side_flipped', m.flips.length) : '' };
    if (room.game === 'go9') return { text: sq(m), note: m.captured ? room.tf('side_took_n', m.captured) : '' };
    if (room.game === 'gomoku' && m.type === 'skill') {
      var skName = _t('gk_sk_' + m.skill);
      if (m.skill === 'shift' && m.from && m.to) return { text: sq(m.from) + ' → ' + sq(m.to), note: skName };
      if (m.skill === 'double' && Array.isArray(m.stones) && m.stones.length === 2) {
        return { text: sq(m.stones[0]) + ' + ' + sq(m.stones[1]), note: skName };
      }
      if (Number.isInteger(m.row) && Number.isInteger(m.col)) return { text: sq(m), note: skName };
      return { text: skName, note: '' };
    }
    return { text: sq(m), note: '' };
  }

  var movesOpen = false;

  function render() {
    var box = document.getElementById('stageInfo');
    if (!box) return;
    if (!room.isMatchGame() || !room.state) {
      box.style.display = 'none';
      box._lastHtml = '';
      return;
    }
    var name = function(i) { return i === room.playerIndex ? _t('you') : window.getPlayerName(i); };
    var stone = function(side) { return '<i class="si-stone ' + sideClass(side) + '"></i>'; };
    var html = '';
    if (room.match && room.match.bestOf > 1) {
      var me = room.playerIndex === 1 ? 1 : 0; // your score always on the left
      var gameNo = Math.min(room.match.played + (room.state.winner == null ? 1 : 0), room.match.bestOf);
      html += '<div class="si-block si-match"><div class="si-title">' + _t('best_of_' + room.match.bestOf) + ' · ' + room.tf('match_game_n', gameNo) + '</div>' +
        '<div class="si-score"><span>' + esc(name(me)) + '</span><b>' + room.match.wins[me] + ' : ' + room.match.wins[1 - me] + '</b><span>' + esc(name(1 - me)) + '</span></div></div>';
    }
    var hist = room.state.moveHistory || [];
    var countTitle = '', counts = null, capRow = '';
    if (room.game === 'reversi' && room.state.scores) {
      countTitle = _t('side_pieces'); counts = [room.state.scores[0], room.state.scores[1]];
    } else if (room.game === 'checkers') {
      countTitle = _t('side_captured'); counts = [0, 0];
      hist.forEach(function(m) { if (m.piece && m.captures) counts[m.piece.side] += m.captures.length; });
    } else if (room.game === 'go9' && room.state.captures) {
      countTitle = _t('side_captured'); counts = [room.state.captures[0] || 0, room.state.captures[1] || 0];
    } else if (room.game === 'chess' || room.game === 'chinesechess' || room.game === 'jungle') {
      var caps = ['', ''];
      hist.forEach(function(m, i) {
        if (!m.captured) return;
        var s0 = moveSide(m, i);
        caps[s0] += room.game === 'jungle' ? JG_FACE[Math.abs(m.captured)] : room.game === 'chess' ? CHESS_FIG[1 - s0][m.captured.toUpperCase()] : xqPieceChar(m.captured);
      });
      capRow = '<div class="si-title">' + _t('side_captured') + '</div>' +
        '<div class="si-cap-list">' +
          '<div class="si-cap">' + stone(0) + '<span>' + (caps[0] || '—') + '</span></div>' +
          '<div class="si-cap">' + stone(1) + '<span>' + (caps[1] || '—') + '</span></div>' +
        '</div>';
    }
    if (counts) {
      html += '<div class="si-block si-count"><div class="si-title">' + countTitle + '</div><div class="si-row">' +
        '<span>' + stone(0) + esc(name(0)) + ' <b>' + counts[0] + '</b></span><span><b>' + counts[1] + '</b> ' + esc(name(1)) + stone(1) + '</span></div></div>';
    } else if (capRow) {
      html += '<div class="si-block si-cap-block">' + capRow + '</div>';
    }
    var recent = '';
    for (var i = hist.length - 1; i >= Math.max(0, hist.length - 12); i--) {
      var mt = moveText(hist[i], i);
      recent += '<li><span class="si-n">' + (i + 1) + '</span>' + stone(moveSide(hist[i], i)) +
        '<span class="si-mv">' + (mt.fig ? '<span class="si-fig">' + mt.fig + '</span>' : '') + esc(mt.text) + '</span>' + (mt.note ? '<span class="si-note">' + esc(mt.note) + '</span>' : '') + '</li>';
    }
    var lastSummary = '';
    if (hist.length > 0) {
      var li = hist.length - 1;
      var lmt = moveText(hist[li], li);
      lastSummary = '<span class="si-moves-last">' + (li + 1) + '. ' +
        (lmt.fig ? '<span class="si-fig">' + lmt.fig + '</span>' : '') + esc(lmt.text) +
        (lmt.note ? ' ' + esc(lmt.note) : '') + '</span>';
    } else {
      lastSummary = '<span class="si-moves-last is-empty">' + _t('side_no_moves') + '</span>';
    }
    html += '<div class="si-block si-moves' + (movesOpen ? ' is-open' : '') + '">' +
      '<button type="button" class="si-moves-toggle" aria-expanded="' + (movesOpen ? 'true' : 'false') + '">' +
        '<span class="si-moves-lbl">' + _t('side_moves') + '</span>' +
        lastSummary +
        '<span class="si-moves-chev" aria-hidden="true">' + (movesOpen ? '▴' : '▾') + '</span>' +
      '</button>' +
      '<div class="si-title">' + _t('side_moves') + '</div>' +
      '<div class="si-moves-body">' +
        (recent ? '<ol>' + recent + '</ol>' : '<div class="si-empty">' + _t('side_no_moves') + '</div>') +
      '</div>' +
    '</div>';
    var prevH = box.offsetHeight;
    if (box._lastHtml !== html) {
      box._lastHtml = html;
      box.innerHTML = html;
      var toggleBtn = box.querySelector('.si-moves-toggle');
      if (toggleBtn) {
        toggleBtn.addEventListener('click', function() {
          movesOpen = !movesOpen;
          var mvBlock = box.querySelector('.si-moves');
          if (mvBlock) mvBlock.classList.toggle('is-open', movesOpen);
          toggleBtn.setAttribute('aria-expanded', movesOpen ? 'true' : 'false');
          var chev = toggleBtn.querySelector('.si-moves-chev');
          if (chev) chev.textContent = movesOpen ? '▴' : '▾';
          window.dispatchEvent(new Event('resize'));
        });
      }
    }
    box.style.display = '';
    // 信息栏高度变了（比如比分卡出现）会挤占棋盘上方空间，让棋盘重新量尺寸
    if (box.offsetHeight !== prevH) window.dispatchEvent(new Event('resize'));
  }

  // Back in the waiting room: the next game starts with the move list closed
  function reset() {
    movesOpen = false;
    var box = document.getElementById('stageInfo');
    if (box) box._lastHtml = '';
  }

  return { render: render, reset: reset, sideClass: sideClass };
};
