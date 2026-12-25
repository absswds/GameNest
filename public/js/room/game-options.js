'use strict';
// Room settings: the summary in the waiting room and the sheet where the host changes them.
// `room` is the live view of the room that room-client.js makes (roomView).
window.RoomParts = window.RoomParts || {};
window.RoomParts.gameOptions = function(room) {
  function optSegRow(label, key, options, currentVal) {
    var cleanLabel = String(label || '').replace(/[:：]\s*$/, '');
    var row = document.createElement('div');
    row.className = 'ui-opt-row';
    row.setAttribute('data-opt-key', key);
    var lbl = document.createElement('div');
    lbl.className = 'ui-opt-label';
    lbl.textContent = cleanLabel;
    row.appendChild(lbl);
    if (window.GNUI && window.GNUI.segmented) {
      row.appendChild(window.GNUI.segmented({
        label: cleanLabel,
        options: options,
        value: currentVal,
        onChange: function(v) { window._setGameOption(key, v); }
      }));
    }
    return row;
  }

  // "Nightmare" only where the game's bot has such a mode (botNightmare from the server)
  function difficultyLevels() {
    return room.nightmare ? ['easy', 'normal', 'hard', 'nightmare'] : ['easy', 'normal', 'hard'];
  }

  function difficultyOpts() {
    return difficultyLevels().map(function(d) { return { value: d, label: _t('difficulty_' + d) }; });
  }

  // A level this game does not offer (a saved "nightmare" from before) plays and shows as hard
  function knownDifficulty(d) {
    if (d === 'nightmare' && !room.nightmare) return 'hard';
    return ['easy', 'normal', 'hard', 'nightmare'].indexOf(d) >= 0 ? d : null;
  }

  function diffLabelText(d) {
    return _t('difficulty_' + (knownDifficulty(d) || 'normal'));
  }

  var optionsSheet = null;
  function ensureSheet() {
    if (optionsSheet || !window.GNUI || !window.GNUI.sheet) return optionsSheet;
    optionsSheet = window.GNUI.sheet({
      id: 'gameOptionsSheet',
      title: _t('game_settings'),
      desktopDialog: true,
      onOpen: function() {
        syncSheet(true);
      },
      onClose: function() {
        var btn = document.getElementById('optSummaryBtn');
        if (btn && (!document.activeElement || document.activeElement === document.body)) {
          try { btn.focus({ preventScroll: true }); } catch (e) { btn.focus(); }
        }
      }
    });
    return optionsSheet;
  }

  // One entry per game with its own settings: `parts` is the summary line in the waiting room,
  // `builders` draw the rows of the settings sheet.
  var GAMES = {
    twentyfour: function(roomOptions, parts, builders) {
      var rt = roomOptions.roundTime || 0;
      var mr = roomOptions.maxRounds || 5;
      parts.push(rt === 0 ? _t('unlimited') : rt + _t('seconds'), mr + _t('rounds'));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('round_time_label'), 'roundTime', [0, 30, 60, 90, 120].map(function(t) {
          return { value: t, label: t === 0 ? _t('unlimited') : t + _t('seconds') };
        }), rt));
        target.appendChild(optSegRow(_t('rc_win_rounds_label'), 'maxRounds', [3, 5, 7, 10].map(function(n) {
          return { value: n, label: n + _t('rounds') };
        }), mr));
      });
    },

    rummikub: function(roomOptions, parts, builders) {
      var breakOn = roomOptions.requireBreak !== false;
      parts.push(_t('break_in_rule') + ': ' + (breakOn ? _t('break_on') : _t('break_off')));
      builders.push(function(target) {
        target.insertAdjacentHTML('beforeend',
          '<label style="display:flex;align-items:center;gap:10px;cursor:pointer;font-size:14px;min-height:44px;">' +
            '<input type="checkbox" id="optRequireBreak" ' + (breakOn ? 'checked' : '') + ' onchange="window._setGameOption(\'requireBreak\', this.checked)">' +
            _t('require_break') +
          '</label>'
        );
      });
    },

    bigtwo: function(roomOptions, parts, builders) {
      var oneCardOn = roomOptions.oneCardRule !== false;
      parts.push(_t('bt_one_card_rule_short') + ': ' + (oneCardOn ? _t('bt_rule_on') : _t('bt_rule_off')));
      builders.push(function(target) {
        target.insertAdjacentHTML('beforeend',
          '<label style="display:flex;align-items:center;gap:10px;cursor:pointer;font-size:14px;min-height:44px;">' +
            '<input type="checkbox" id="optOneCardRule" ' + (oneCardOn ? 'checked' : '') + ' onchange="window._setGameOption(\'oneCardRule\', this.checked)">' +
            _t('bt_one_card_rule') +
          '</label>'
        );
      });
    },

    doudizhu: function(roomOptions, parts, builders) {
      var bm = roomOptions.bidMode || 'rob';
      var fc = roomOptions.firstCaller || 'random';
      var pt = Number(roomOptions.playTimeLimit) || 20;
      var tr = Number(roomOptions.totalRounds) || 3;
      parts.push(
        bm === 'rob' ? _t('ddz_bid_mode_rob') : _t('ddz_bid_mode_score'),
        fc === 'winner' ? _t('ddz_first_caller_winner') : _t('ddz_first_caller_random'),
        _t('ddz_play_time_' + pt) || (pt + _t('seconds')),
        _t('ddz_total_rounds_' + tr) || (tr + _t('rounds'))
      );
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('ddz_bid_mode'), 'bidMode', [
          { value: 'rob', label: _t('ddz_bid_mode_rob') },
          { value: 'score', label: _t('ddz_bid_mode_score') }
        ], bm));
        target.appendChild(optSegRow(_t('ddz_first_caller'), 'firstCaller', [
          { value: 'random', label: _t('ddz_first_caller_random') },
          { value: 'winner', label: _t('ddz_first_caller_winner') }
        ], fc));
        target.appendChild(optSegRow(_t('ddz_play_time'), 'playTimeLimit', [10, 20, 60, 300].map(function(t) {
          return { value: t, label: _t('ddz_play_time_' + t) };
        }), pt));
        target.appendChild(optSegRow(_t('ddz_total_rounds'), 'totalRounds', [3, 6, 9, 12].map(function(n) {
          return { value: n, label: _t('ddz_total_rounds_' + n) };
        }), tr));
      });
    },

    monopoly: function(roomOptions, parts, builders) {
      var rl = roomOptions.roundLimit !== undefined ? Number(roomOptions.roundLimit) : 50;
      var rlLabel = function(v) { return v === 0 ? _t('mono_round_limit_0') : v + _t('mono_round_limit_n'); };
      parts.push(rlLabel(rl));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('mono_round_limit'), 'roundLimit', [30, 50, 80, 0].map(function(v) {
          return { value: v, label: rlLabel(v) };
        }), rl));
      });
    },

    sheeptile: function(roomOptions, parts, builders) {
      var sameBoard = roomOptions.sameBoard !== false;
      parts.push(sameBoard ? _t('same_board') : _t('random_boards'));
      builders.push(function(target) {
        target.insertAdjacentHTML('beforeend',
          '<label style="display:flex;align-items:center;gap:10px;cursor:pointer;font-size:14px;min-height:44px;">' +
            '<input type="checkbox" id="optSameBoard" ' + (sameBoard ? 'checked' : '') + ' onchange="window._setGameOption(\'sameBoard\', this.checked)">' +
            _t('same_board') +
          '</label>' +
          '<div style="font-size:12px;color:var(--text-muted);margin-top:4px;">' + _t('random_boards') + '</div>'
        );
      });
    },

    truthdare: function(roomOptions, parts, builders) {
      var tdDecks = [
        ['icebreaker', _t('deck_icebreaker')],
        ['party', _t('deck_party')],
        ['deep', _t('deck_deep')],
        ['challenge', _t('deck_challenge')],
        ['custom', _t('deck_custom')]
      ];
      var tdEnabled = Array.isArray(roomOptions.enabledDecks) && roomOptions.enabledDecks.length > 0
        ? roomOptions.enabledDecks : ['icebreaker', 'party', 'deep', 'challenge'];
      var tdTruths = escapeHtml(roomOptions.customTruths || '');
      var tdDares = escapeHtml(roomOptions.customDares || '');
      var tdNames = window.listOf(tdDecks.filter(function(d) { return tdEnabled.indexOf(d[0]) >= 0; }).map(function(d) { return d[1]; }));
      var truthCount = (roomOptions.customTruths || '').split(/\r?\n|[;；]/).filter(function(x) { return x.trim(); }).length;
      var dareCount = (roomOptions.customDares || '').split(/\r?\n|[;；]/).filter(function(x) { return x.trim(); }).length;
      parts.push(tdNames || _t('deck_custom'));
      if (truthCount + dareCount > 0) parts.push(_t('deck_custom') + ' ' + (truthCount + dareCount));
      builders.push(function(target) {
        var tdDeckHtml = '';
        tdDecks.forEach(function(d) {
          var checked = tdEnabled.indexOf(d[0]) >= 0;
          tdDeckHtml += '<label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;font-size:13px;margin:2px 10px 2px 0;">' +
            '<input type="checkbox" class="td-deck" value="' + d[0] + '"' + (checked ? ' checked' : '') + ' onchange="window._tdCollectDecks()">' + d[1] + '</label>';
        });
        target.insertAdjacentHTML('beforeend',
          '<div style="font-size:13px;margin-bottom:8px;">' + _t('enable_decks') + ':<br>' + tdDeckHtml + '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:13px;">' +
            '<label>' + _t('custom_truths') + '<textarea id="optTdTruths" rows="3" style="width:100%;margin-top:4px;border:1px solid var(--border);border-radius:8px;padding:6px;font-size:13px;box-sizing:border-box;" placeholder="' + _t('custom_truths_placeholder') + '">' + tdTruths + '</textarea></label>' +
            '<label>' + _t('custom_dares') + '<textarea id="optTdDares" rows="3" style="width:100%;margin-top:4px;border:1px solid var(--border);border-radius:8px;padding:6px;font-size:13px;box-sizing:border-box;" placeholder="' + _t('custom_dares_placeholder') + '">' + tdDares + '</textarea></label>' +
          '</div>' +
          '<button type="button" class="btn btn-outline btn-sm" style="margin-top:8px;" onclick="window._tdSaveCustom()">' + _t('save_custom_decks') + '</button>' +
          '<div style="font-size:12px;color:var(--text-muted);margin-top:6px;">' + _t('truthdare_rule_hint') + '</div>'
        );
      });
    },

    werewolf: function(roomOptions, parts, builders) {
      var wwSpeech = roomOptions.speechTime || 60;
      var wwSheriff = roomOptions.sheriff !== false;
      var wwTalk = roomOptions.talkMode === 'chat' ? 'chat' : 'face';
      var wwDiscuss = roomOptions.discussTime !== undefined ? roomOptions.discussTime : 60;
      var wwDiscussLabel = function(v) { return v ? v + _t('seconds') : _t('ww_off'); };
      parts.push(
        _t(wwTalk === 'chat' ? 'ww_talk_chat' : 'ww_talk_face'),
        _t('ww_discuss_time') + ' ' + wwDiscussLabel(wwDiscuss),
        wwSpeech + _t('seconds'),
        _t('ww_sheriff_opt') + ' ' + _t(wwSheriff ? 'ww_on' : 'ww_off')
      );
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('ww_talk_mode'), 'talkMode', [
          { value: 'face', label: _t('ww_talk_face') },
          { value: 'chat', label: _t('ww_talk_chat') }
        ], wwTalk));
        target.appendChild(optSegRow(_t('ww_discuss_time'), 'discussTime', [0, 60, 120, 180].map(function(v) {
          return { value: v, label: wwDiscussLabel(v) };
        }), wwDiscuss));
        target.appendChild(optSegRow(_t('ww_speech_time'), 'speechTime', [30, 60, 90, 120, 180].map(function(v) {
          return { value: v, label: v + _t('seconds') };
        }), wwSpeech));
        target.appendChild(optSegRow(_t('ww_sheriff_opt'), 'sheriff', [
          { value: true, label: _t('ww_on') },
          { value: false, label: _t('ww_off') }
        ], wwSheriff));
        target.insertAdjacentHTML('beforeend',
          '<div style="font-size:12px;color:var(--text-muted);margin-top:8px;line-height:1.5;">' + _t('ww_setup_hint') + '</div>'
        );
      });
    },

    undercover: function(roomOptions, parts, builders) {
      var ucTalk = roomOptions.talkMode === 'chat' ? 'chat' : 'face';
      var ucTime = [30, 45, 60].indexOf(Number(roomOptions.speechTime)) >= 0 ? Number(roomOptions.speechTime) : 45;
      var ucCount = (roomOptions.ucCount === 1 || roomOptions.ucCount === '1') ? '1' : (roomOptions.ucCount === 2 || roomOptions.ucCount === '2') ? '2' : 'auto';
      var ucCountVal = ucCount === '1' ? 1 : ucCount === '2' ? 2 : 'auto';
      var ucCountLabel = ucCount === '1' ? _t('uc_opt_count_1') : ucCount === '2' ? _t('uc_opt_count_2') : _t('uc_opt_count_auto');
      var ucBlank = !!roomOptions.blank;
      var ucDiff = knownDifficulty(roomOptions.difficulty) || 'normal';
      var ucWD = ['mixed', 'easy', 'normal', 'hard'].indexOf(roomOptions.wordDiff) >= 0 ? roomOptions.wordDiff : 'mixed';
      parts.push(_t(ucTalk === 'chat' ? 'uc_opt_talk_chat' : 'uc_opt_talk_face'), _t('uc_opt_time_' + ucTime), ucCountLabel);
      if (ucBlank) parts.push(_t('uc_opt_blank_label'));
      parts.push(_t('uc_worddiff_' + ucWD), diffLabelText(ucDiff));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('uc_opt_talk_label'), 'talkMode', [
          { value: 'face', label: _t('uc_opt_talk_face') },
          { value: 'chat', label: _t('uc_opt_talk_chat') }
        ], ucTalk));
        target.appendChild(optSegRow(_t('uc_opt_time_label'), 'speechTime', [
          { value: 30, label: _t('uc_opt_time_30') },
          { value: 45, label: _t('uc_opt_time_45') },
          { value: 60, label: _t('uc_opt_time_60') }
        ], ucTime));
        target.appendChild(optSegRow(_t('uc_opt_count_label'), 'ucCount', [
          { value: 'auto', label: _t('uc_opt_count_auto') },
          { value: 1, label: _t('uc_opt_count_1') },
          { value: 2, label: _t('uc_opt_count_2') }
        ], ucCountVal));
        target.insertAdjacentHTML('beforeend',
          '<label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:14px;margin:10px 0;"><input type="checkbox" id="optUcBlank"' + (ucBlank ? ' checked' : '') + ' onchange="window._setGameOption(\'blank\', this.checked)">' + _t('uc_opt_blank_label') + '</label>'
        );
        target.appendChild(optSegRow(_t('uc_opt_worddiff_label'), 'wordDiff', ['mixed', 'easy', 'normal', 'hard'].map(function(d) {
          return { value: d, label: _t('uc_worddiff_' + d) };
        }), ucWD));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), ucDiff));
        target.insertAdjacentHTML('beforeend',
          '<div style="font-size:12px;color:var(--text-muted);margin-top:8px;">' + _t('uc_bot_hint') + '</div>'
        );
      });
    },

    codewords: function(roomOptions, parts, builders) {
      var cwTime = [0, 60, 180].indexOf(Number(roomOptions.thinkTime)) >= 0 && roomOptions.thinkTime !== undefined ? Number(roomOptions.thinkTime) : 120;
      var cwDiff = knownDifficulty(roomOptions.difficulty) || 'normal';
      var cwTimeText = function(n) { return n ? _t('cw_opt_time_n').replace('%s', n) : _t('cw_opt_time_0'); };
      parts.push(_t('cw_opt_time') + ' ' + cwTimeText(cwTime), diffLabelText(cwDiff));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('cw_opt_time'), 'thinkTime', [60, 120, 180, 0].map(function(n) { return { value: n, label: cwTimeText(n) }; }), cwTime));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), cwDiff));
        target.insertAdjacentHTML('beforeend', '<div style="font-size:12px;color:var(--text-muted);margin-top:8px;line-height:1.5;">' + _t('cw_opt_hint') + '<br>' + _t('cw_bot_hint') + '</div>');
      });
    },

    mole: function(roomOptions, parts, builders) {
      var mlSetup = ['few', 'more', 'all'].indexOf(roomOptions.moleSetup) >= 0 ? roomOptions.moleSetup : 'auto';
      var mlTime = [0, 60, 180].indexOf(Number(roomOptions.thinkTime)) >= 0 && roomOptions.thinkTime !== undefined ? Number(roomOptions.thinkTime) : 120;
      var mlDiff = knownDifficulty(roomOptions.difficulty) || 'normal';
      var mlTimeText = function(n) { return n ? _t('ml_opt_time_n').replace('%s', n) : _t('ml_opt_time_0'); };
      parts.push(_t('ml_opt_setup') + ' ' + _t('ml_opt_setup_' + mlSetup), _t('ml_opt_time') + ' ' + mlTimeText(mlTime), diffLabelText(mlDiff));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('ml_opt_setup'), 'moleSetup', ['auto', 'few', 'more', 'all'].map(function(k) { return { value: k, label: _t('ml_opt_setup_' + k) }; }), mlSetup));
        target.insertAdjacentHTML('beforeend', '<div style="font-size:12px;color:var(--text-muted);margin:-4px 0 10px;line-height:1.5;">' + _t('ml_opt_setup_hint') + '</div>');
        target.appendChild(optSegRow(_t('ml_opt_time'), 'thinkTime', [60, 120, 180, 0].map(function(n) { return { value: n, label: mlTimeText(n) }; }), mlTime));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), mlDiff));
        target.insertAdjacentHTML('beforeend', '<div style="font-size:12px;color:var(--text-muted);margin-top:8px;">' + _t('ml_bot_hint') + '</div>');
      });
    },

    drawguess: function(roomOptions, parts, builders) {
      var dgCats = [['animal',_t('cat_animal')],['food',_t('cat_food')],['daily',_t('cat_daily')],['action',_t('cat_action')],['place',_t('cat_place')],['idiom',_t('cat_idiom')],['movie',_t('cat_movie')],['internet',_t('cat_internet')]];
      var selCats = Array.isArray(roomOptions.categories) && roomOptions.categories.length > 0
        ? roomOptions.categories : dgCats.map(function(c){ return c[0]; });
      var dgDraw = roomOptions.drawTime !== undefined ? roomOptions.drawTime : 90;
      var dgGuess = roomOptions.guessTime !== undefined ? roomOptions.guessTime : 45;
      var dgChoices = roomOptions.wordChoices !== undefined ? roomOptions.wordChoices : 3;
      var dgRounds = roomOptions.rounds !== undefined ? roomOptions.rounds : 0;
      var dgMode = roomOptions.mode || 'stage';
      function _dgRoundsLbl(v) { return v ? _t('dg_rounds_each') + v + _t('dg_rounds_times') : _t('dg_rounds_auto'); }
      function _dgTimeLbl(v) { return v === 0 ? _t('unlimited') : v + _t('seconds'); }
      parts.push(
        dgMode === 'stage' ? _t('mode_stage') : _t('mode_whisper'),
        _dgTimeLbl(dgDraw),
        _dgTimeLbl(dgGuess),
        dgChoices + _t('dg_choices_suffix'),
        _dgRoundsLbl(dgRounds)
      );
      builders.push(function(target) {
        var catHtml = '';
        dgCats.forEach(function(c) {
          var on = selCats.indexOf(c[0]) >= 0;
          catHtml += '<label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;font-size:13px;margin:2px 8px 2px 0;">' +
            '<input type="checkbox" class="dg-cat" value="' + c[0] + '"' + (on ? ' checked' : '') + ' onchange="window._dgCollectCats()">' + c[1] + '</label>';
        });
        var customVal = (roomOptions.customWords || '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
        target.appendChild(optSegRow(_t('mode_label'), 'mode', [
          { value: 'stage', label: _t('mode_stage') },
          { value: 'whisper', label: _t('mode_whisper') }
        ], dgMode));
        target.insertAdjacentHTML('beforeend',
          '<div style="font-size:13px;margin:10px 0 8px;">' + _t('word_categories') + ':<br>' + catHtml + '</div>'
        );
        target.appendChild(optSegRow(_t('draw_time_label'), 'drawTime', [45, 60, 90, 120, 0].map(function(v) {
          return { value: v, label: _dgTimeLbl(v) };
        }), dgDraw));
        target.appendChild(optSegRow(_t('guess_time_label'), 'guessTime', [30, 45, 60, 90, 0].map(function(v) {
          return { value: v, label: _dgTimeLbl(v) };
        }), dgGuess));
        target.appendChild(optSegRow(_t('word_count_label'), 'wordChoices', [
          { value: 1, label: _t('label_1choice') },
          { value: 2, label: _t('label_2choices') },
          { value: 3, label: _t('label_3choices') },
          { value: 5, label: _t('label_5choices') }
        ], dgChoices));
        target.appendChild(optSegRow(_t('dg_rounds_label'), 'rounds', [0, 1, 2, 3, 4].map(function(v) {
          return { value: v, label: _dgRoundsLbl(v) };
        }), dgRounds));
        target.insertAdjacentHTML('beforeend',
          '<div style="font-size:13px;margin-top:10px;">' + _t('custom_words_label') + ':<br>' +
            '<textarea id="optDgCustom" rows="2" style="width:100%;margin-top:4px;border:1px solid var(--border);border-radius:8px;padding:6px;font-size:13px;box-sizing:border-box;" placeholder="' + _t('custom_words_placeholder') + '">' + customVal + '</textarea>' +
            '<button type="button" class="btn btn-outline btn-sm" style="margin-top:6px;" onclick="window._setGameOption(\'customWords\', document.getElementById(\'optDgCustom\').value)">' + _t('save_custom_words') + '</button>' +
          '</div>'
        );
      });
    },

    reversi: function(roomOptions, parts, builders) {
      var bs = roomOptions.boardSize || 8;
      var rvDiff = knownDifficulty(roomOptions.difficulty) || 'normal';
      parts.push(bs + '×' + bs, diffLabelText(rvDiff));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('ec_board_size'), 'boardSize', [
          { value: 8, label: '8×8' },
          { value: 10, label: '10×10' },
          { value: 12, label: '12×12' }
        ], bs));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), rvDiff));
      });
    },

    'mahjong-sichuan': function(roomOptions, parts, builders) {
      var mjMode = roomOptions.mahjongMode || 'sichuan';
      var maxFanLabel = function(v) { return v ? room.tf('mj_fan_n', v) : _t('mj_fan_nolimit'); };
      parts.push(mjMode === 'cantonese' ? _t('mahjong_mode_cantonese') : _t('mahjong_mode_sichuan'));
      if (mjMode === 'cantonese') {
        parts.push(maxFanLabel(roomOptions.mj_maxFan), roomOptions.mj_minFan ? room.tf('mj_fan_n', roomOptions.mj_minFan) : _t('mj_fan_chicken'));
      }
      function mjToggle(key, labelKey) {
        var checked = roomOptions[key] === true || roomOptions[key] === 'true';
        var desc = _t(labelKey + '_desc');
        var descHtml = (desc && desc !== labelKey + '_desc')
          ? '<div style="font-size:12px;color:var(--text-muted);margin:-2px 0 6px 24px;line-height:1.4;">' + desc + '</div>'
          : '';
        return '<label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px;margin-bottom:6px;">' +
          '<input type="checkbox" ' + (checked ? 'checked' : '') + ' onchange="window._setGameOption(\'' + key + '\', this.checked)" style="width:16px;height:16px;cursor:pointer;">' +
          _t(labelKey) +
          '</label>' + descHtml;
      }
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('mahjong_mode'), 'mahjongMode', [
          { value: 'sichuan', label: _t('mahjong_mode_sichuan') },
          { value: 'cantonese', label: _t('mahjong_mode_cantonese') }
        ], mjMode));
        if (mjMode === 'sichuan') {
          target.insertAdjacentHTML('beforeend',
            '<div style="border-top:1px solid var(--border);padding-top:8px;margin-top:8px;">' +
              '<div style="font-size:12px;font-weight:600;margin-bottom:6px;color:var(--text-muted);">' + _t('mj_rules_title') + '</div>' +
              mjToggle('mj_bloodBattle', 'mj_rule_bloodBattle') +
              mjToggle('mj_multiWinner', 'mj_rule_multiWinner') +
              mjToggle('mj_rain', 'mj_rule_rain') +
              mjToggle('mj_checkFlowerPig', 'mj_rule_checkFlowerPig') +
              mjToggle('mj_checkBigCall', 'mj_rule_checkBigCall') +
              mjToggle('mj_lastFourAutoWin', 'mj_rule_lastFourAutoWin') +
              mjToggle('mj_swapThree', 'mj_rule_swapThree') +
            '</div>'
          );
        } else if (mjMode === 'cantonese') {
          var mjCant = document.createElement('div');
          mjCant.style.cssText = 'border-top:1px solid var(--border);padding-top:8px;margin-top:8px;';
          mjCant.innerHTML =
            '<div style="font-size:12px;font-weight:600;margin-bottom:6px;color:var(--text-muted);">' + _t('mj_rules_cantonese') + '</div>' +
            mjToggle('mj_buyTiles', 'mj_rule_buyTiles') +
            mjToggle('mj_wildcard', 'mj_rule_wildcard');
          mjCant.appendChild(optSegRow(_t('mj_rule_maxFan'), 'mj_maxFan', [
            { value: 0, label: _t('mj_fan_nolimit') },
            { value: 3, label: room.tf('mj_fan_n', 3) },
            { value: 4, label: room.tf('mj_fan_n', 4) },
            { value: 5, label: room.tf('mj_fan_n', 5) }
          ], Number(roomOptions.mj_maxFan) || 0));
          mjCant.appendChild(optSegRow(_t('mj_rule_minFan'), 'mj_minFan', [
            { value: 0, label: _t('mj_fan_chicken') },
            { value: 1, label: room.tf('mj_fan_n', 1) },
            { value: 3, label: room.tf('mj_fan_n', 3) }
          ], Number(roomOptions.mj_minFan) || 0));
          target.appendChild(mjCant);
        }
      });
    },

    paodekuai: function(roomOptions, parts, builders) {
      var pdkMustBeat = roomOptions.mustBeat !== false && roomOptions.mustBeat !== 'false';
      var pdkRounds = [1, 3, 5, 8].indexOf(Number(roomOptions.rounds)) >= 0 ? Number(roomOptions.rounds) : 3;
      var pdkTurnTime = [0, 15, 20, 30].indexOf(Number(roomOptions.turnTime)) >= 0 ? Number(roomOptions.turnTime) : 20;
      var pdkDiff = knownDifficulty(roomOptions.difficulty) || 'normal';
      var pdkTimeLabel = pdkTurnTime === 0 ? _t('pdk_turn_time_off') : room.tf('pdk_turn_time_n', pdkTurnTime);
      parts.push(
        pdkMustBeat ? _t('pdk_must_beat_on') : _t('pdk_must_beat_off'),
        room.tf('pdk_rounds_n', pdkRounds),
        pdkTimeLabel,
        diffLabelText(pdkDiff)
      );
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('pdk_must_beat_opt'), 'mustBeat', [
          { value: true, label: _t('pdk_must_beat_on') },
          { value: false, label: _t('pdk_must_beat_off') }
        ], pdkMustBeat));
        target.appendChild(optSegRow(_t('pdk_rounds_opt'), 'rounds', [1, 3, 5, 8].map(function(n) {
          return { value: n, label: room.tf('pdk_rounds_n', n) };
        }), pdkRounds));
        target.appendChild(optSegRow(_t('pdk_turn_time_opt'), 'turnTime', [
          { value: 0, label: _t('pdk_turn_time_off') },
          { value: 15, label: room.tf('pdk_turn_time_n', 15) },
          { value: 20, label: room.tf('pdk_turn_time_n', 20) },
          { value: 30, label: room.tf('pdk_turn_time_n', 30) }
        ], pdkTurnTime));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), pdkDiff));
      });
    },

    guandan: function(roomOptions, parts, builders) {
      var gdLenRaw = roomOptions.gdLength;
      var gdLength = (Number(gdLenRaw) === 4 || Number(gdLenRaw) === 8) ? Number(gdLenRaw) : 'A';
      var gdTimeRaw = roomOptions.gdTurnTime;
      var gdTurnTime = (gdTimeRaw !== undefined && gdTimeRaw !== null && gdTimeRaw !== '' && [0, 20, 30].indexOf(Number(gdTimeRaw)) >= 0) ? Number(gdTimeRaw) : 30;
      var gdDiff = knownDifficulty(roomOptions.difficulty) || 'normal';
      var gdLenLabel = gdLength === 'A' ? _t('gd_length_a') : room.tf('gd_length_n', gdLength);
      var gdTimeLabel = gdTurnTime === 0 ? _t('gd_turn_time_off') : room.tf('gd_turn_time_n', gdTurnTime);
      parts.push(gdLenLabel, gdTimeLabel, diffLabelText(gdDiff));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('gd_length_opt'), 'gdLength', [
          { value: 'A', label: _t('gd_length_a') },
          { value: 4, label: room.tf('gd_length_n', 4) },
          { value: 8, label: room.tf('gd_length_n', 8) }
        ], gdLength));
        target.appendChild(optSegRow(_t('gd_turn_time_opt'), 'gdTurnTime', [
          { value: 0, label: _t('gd_turn_time_off') },
          { value: 20, label: room.tf('gd_turn_time_n', 20) },
          { value: 30, label: room.tf('gd_turn_time_n', 30) }
        ], gdTurnTime));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), gdDiff));
      });
    },

    liarsdice: function(roomOptions, parts, builders) {
      var ldStartDice = [3, 4, 5].indexOf(Number(roomOptions.startDice)) >= 0 ? Number(roomOptions.startDice) : 5;
      var ldOnesWild = roomOptions.onesWild !== false && roomOptions.onesWild !== 'false';
      var ldTurnTime = [0, 15, 20, 30].indexOf(Number(roomOptions.turnTime)) >= 0 ? Number(roomOptions.turnTime) : 20;
      var ldDiff = knownDifficulty(roomOptions.difficulty) || 'normal';
      var ldTimeLabel = ldTurnTime === 0 ? _t('ld_turn_time_off') : room.tf('ld_turn_time_n', ldTurnTime);
      parts.push(
        room.tf('ld_start_dice_n', ldStartDice),
        _t('ld_ones_wild_opt') + ' ' + (ldOnesWild ? _t('ld_ones_wild_yes') : _t('ld_ones_wild_no')),
        ldTimeLabel,
        diffLabelText(ldDiff)
      );
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('ld_start_dice_opt'), 'startDice', [3, 4, 5].map(function(n) {
          return { value: n, label: room.tf('ld_start_dice_n', n) };
        }), ldStartDice));
        target.appendChild(optSegRow(_t('ld_ones_wild_opt'), 'onesWild', [
          { value: true, label: _t('ld_ones_wild_yes') },
          { value: false, label: _t('ld_ones_wild_no') }
        ], ldOnesWild));
        target.appendChild(optSegRow(_t('ld_turn_time_opt'), 'turnTime', [
          { value: 0, label: _t('ld_turn_time_off') },
          { value: 15, label: room.tf('ld_turn_time_n', 15) },
          { value: 20, label: room.tf('ld_turn_time_n', 20) },
          { value: 30, label: room.tf('ld_turn_time_n', 30) }
        ], ldTurnTime));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), ldDiff));
      });
    },

    quizrace: function(roomOptions, parts, builders) {
      var qrCount = [10, 15, 20].indexOf(Number(roomOptions.questionCount)) >= 0 ? Number(roomOptions.questionCount) : 10;
      var qrTime = [10, 15, 20].indexOf(Number(roomOptions.timePerQuestion)) >= 0 ? Number(roomOptions.timePerQuestion) : 15;
      var qrDiff = knownDifficulty(roomOptions.difficulty) || 'normal';
      var qrCats = ['all', 'general', 'geography', 'science', 'history', 'nature', 'sports', 'culture', 'food', 'idiom', 'life', 'cncult', 'anime', 'mental'];
      // These two have no questions in the other languages (games/lib/words/quiz-*.js)
      if (['ja', 'ko', 'es'].indexOf(window.__UI_LANG) >= 0) qrCats = qrCats.filter(function(c) { return c !== 'cncult' && c !== 'anime'; });
      var qrCat = qrCats.indexOf(roomOptions.category) >= 0 ? roomOptions.category : 'all';
      var qrQD = ['mixed', 'easy', 'normal', 'hard'].indexOf(roomOptions.questionDiff) >= 0 ? roomOptions.questionDiff : 'mixed';
      var qrSelStyle = 'background:var(--bg);border:1px solid var(--border);border-radius:8px;padding:6px 10px;font-size:14px;min-height:44px;max-width:100%;';
      parts.push(
        qrCount + _t('qr_opt_questions_unit'),
        qrTime + _t('qr_opt_seconds_unit'),
        _t('qr_cat_' + qrCat),
        _t('qr_qdiff_' + qrQD),
        diffLabelText(qrDiff)
      );
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('qr_opt_question_count'), 'questionCount', [10, 15, 20].map(function(n) {
          return { value: n, label: n + _t('qr_opt_questions_unit') };
        }), qrCount));
        target.appendChild(optSegRow(_t('qr_opt_time_per_question'), 'timePerQuestion', [10, 15, 20].map(function(s) {
          return { value: s, label: s + _t('qr_opt_seconds_unit') };
        }), qrTime));
        target.insertAdjacentHTML('beforeend',
          '<div class="ui-opt-row">' +
            '<label class="ui-opt-label" for="optQrCategory">' + _t('qr_opt_category').replace(/[:：]\s*$/, '') + '</label>' +
            '<select id="optQrCategory" onchange="window._setGameOption(\'category\', this.value)" style="' + qrSelStyle + '">' +
              qrCats.map(function(c) { return '<option value="' + c + '"' + (qrCat === c ? ' selected' : '') + '>' + _t('qr_cat_' + c) + '</option>'; }).join('') +
            '</select>' +
          '</div>'
        );
        target.appendChild(optSegRow(_t('qr_opt_qdiff'), 'questionDiff', ['mixed', 'easy', 'normal', 'hard'].map(function(d) {
          return { value: d, label: _t('qr_qdiff_' + d) };
        }), qrQD));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), qrDiff));
      });
    },

    reflexparty: function(roomOptions, parts, builders) {
      var rpRounds = [5, 10, 15].indexOf(Number(roomOptions.rounds)) >= 0 ? Number(roomOptions.rounds) : 10;
      var rpDiff = knownDifficulty(roomOptions.difficulty) || 'normal';
      parts.push(room.tf('rp_rounds_n', rpRounds), diffLabelText(rpDiff));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('rp_opt_rounds'), 'rounds', [5, 10, 15].map(function(n) {
          return { value: n, label: room.tf('rp_rounds_n', n) };
        }), rpRounds));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), rpDiff));
      });
    },

    charades: function(roomOptions, parts, builders) {
      var chdTime = [60, 90, 120].indexOf(Number(roomOptions.turnTime)) >= 0 ? Number(roomOptions.turnTime) : 90;
      var chdRounds = [1, 2, 3].indexOf(Number(roomOptions.charadesRounds)) >= 0 ? Number(roomOptions.charadesRounds) : 1;
      var chdPacks = ['mix', 'animal', 'food', 'action', 'job', 'life', 'place'];
      var chdPack = chdPacks.indexOf(roomOptions.charadesPack) >= 0 ? roomOptions.charadesPack : 'mix';
      var chdHold = roomOptions.charadesHold === 'forehead' ? 'forehead' : 'act';
      var chdTalk = roomOptions.charadesTalk === 'mime' ? 'mime' : 'talk';
      var chdSelStyle = 'background:var(--bg);border:1px solid var(--border);border-radius:8px;padding:6px 10px;font-size:14px;min-height:44px;max-width:100%;';
      parts.push(room.tf('chd_time_n', chdTime), room.tf('chd_rounds_n', chdRounds), _t('chd_pack_' + chdPack), _t('chd_hold_' + chdHold));
      if (chdHold === 'act') parts.push(_t('chd_talk_' + chdTalk));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('chd_opt_time'), 'turnTime', [60, 90, 120].map(function(s) {
          return { value: s, label: room.tf('chd_time_n', s) };
        }), chdTime));
        target.appendChild(optSegRow(_t('chd_opt_rounds'), 'charadesRounds', [1, 2, 3].map(function(n) {
          return { value: n, label: room.tf('chd_rounds_n', n) };
        }), chdRounds));
        target.insertAdjacentHTML('beforeend',
          '<div class="ui-opt-row">' +
            '<label class="ui-opt-label" for="optChdPack">' + _t('chd_opt_pack').replace(/[:：]\s*$/, '') + '</label>' +
            '<select id="optChdPack" onchange="window._setGameOption(\'charadesPack\', this.value)" style="' + chdSelStyle + '">' +
              chdPacks.map(function(p) { return '<option value="' + p + '"' + (chdPack === p ? ' selected' : '') + '>' + _t('chd_pack_' + p) + '</option>'; }).join('') +
            '</select>' +
          '</div>'
        );
        target.appendChild(optSegRow(_t('chd_opt_hold'), 'charadesHold', [
          { value: 'act', label: _t('chd_hold_act') },
          { value: 'forehead', label: _t('chd_hold_forehead') }
        ], chdHold));
        if (chdHold === 'act') {
          target.appendChild(optSegRow(_t('chd_opt_talk'), 'charadesTalk', [
            { value: 'talk', label: _t('chd_talk_talk') },
            { value: 'mime', label: _t('chd_talk_mime') }
          ], chdTalk));
        }
      });
    },

    turtlesoup: function(roomOptions, parts, builders) {
      var tsTime = [300, 600, 900].indexOf(Number(roomOptions.soupTime)) >= 0 ? Number(roomOptions.soupTime) : 600;
      var tsRounds = [1, 2].indexOf(Number(roomOptions.soupRounds)) >= 0 ? Number(roomOptions.soupRounds) : 1;
      var tsTalk = roomOptions.soupTalk === 'chat' ? 'chat' : 'face';
      var tsLevel = ['mix', 'easy', 'normal', 'hard'].indexOf(roomOptions.soupLevel) >= 0 ? roomOptions.soupLevel : 'mix';
      parts.push(room.tf('ts_time_min_n', Math.round(tsTime / 60)), room.tf('ts_rounds_n', tsRounds), _t('ts_talk_' + tsTalk), _t('ts_level_' + tsLevel));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('ts_opt_time'), 'soupTime', [300, 600, 900].map(function(s) {
          return { value: s, label: room.tf('ts_time_min_n', Math.round(s / 60)) };
        }), tsTime));
        target.appendChild(optSegRow(_t('ts_opt_rounds'), 'soupRounds', [1, 2].map(function(n) {
          return { value: n, label: room.tf('ts_rounds_n', n) };
        }), tsRounds));
        target.appendChild(optSegRow(_t('ts_opt_talk'), 'soupTalk', [
          { value: 'face', label: _t('ts_talk_face') },
          { value: 'chat', label: _t('ts_talk_chat') }
        ], tsTalk));
        target.appendChild(optSegRow(_t('ts_opt_level'), 'soupLevel', [
          { value: 'mix', label: _t('ts_level_mix') },
          { value: 'easy', label: _t('ts_level_easy') },
          { value: 'normal', label: _t('ts_level_normal') },
          { value: 'hard', label: _t('ts_level_hard') }
        ], tsLevel));
      });
    },

    blackjack: function(roomOptions, parts, builders) {
      var bjDecks = [1, 2, 4].indexOf(Number(roomOptions.decks)) >= 0 ? Number(roomOptions.decks) : 2;
      var bjRounds = [5, 10, 15].indexOf(Number(roomOptions.rounds)) >= 0 ? Number(roomOptions.rounds) : 10;
      var bjTime = [0, 15, 20, 30].indexOf(Number(roomOptions.turnTime)) >= 0 ? Number(roomOptions.turnTime) : 20;
      var bjDiff = knownDifficulty(roomOptions.difficulty) || 'normal';
      var bjTimeLbl = bjTime === 0 ? _t('pdk_turn_time_off') : room.tf('pdk_turn_time_n', bjTime);
      parts.push(
        bjDecks + _t('bj_decks_unit'),
        bjRounds + _t('bj_rounds_unit'),
        bjTimeLbl,
        diffLabelText(bjDiff)
      );
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('bj_opt_decks'), 'decks', [1, 2, 4].map(function(d) {
          return { value: d, label: d + _t('bj_decks_unit') };
        }), bjDecks));
        target.appendChild(optSegRow(_t('bj_opt_rounds'), 'rounds', [5, 10, 15].map(function(r) {
          return { value: r, label: r + _t('bj_rounds_unit') };
        }), bjRounds));
        target.appendChild(optSegRow(_t('bj_opt_time'), 'turnTime', [
          { value: 0, label: _t('pdk_turn_time_off') },
          { value: 15, label: room.tf('pdk_turn_time_n', 15) },
          { value: 20, label: room.tf('pdk_turn_time_n', 20) },
          { value: 30, label: room.tf('pdk_turn_time_n', 30) }
        ], bjTime));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), bjDiff));
      });
    },

    pool: function(roomOptions, parts, builders) {
      var poolVariant = roomOptions.variant === 'snooker' ? 'snooker' : '8ball';
      var poolDiff = knownDifficulty(roomOptions.difficulty) || 'normal';
      parts.push(_t(poolVariant === 'snooker' ? 'pool_variant_snooker' : 'pool_variant_8ball'), diffLabelText(poolDiff));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('pool_variant_label'), 'variant', [
          { value: '8ball', label: _t('pool_variant_8ball') },
          { value: 'snooker', label: _t('pool_variant_snooker') }
        ], poolVariant));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), poolDiff));
      });
    },

    airhockey: function(roomOptions, parts, builders) {
      var ahTarget = [5, 7, 9].indexOf(Number(roomOptions.target)) >= 0 ? Number(roomOptions.target) : 7;
      var ahItems = roomOptions.ahItems === true || roomOptions.ahItems === 'true';
      var ahDiff = knownDifficulty(roomOptions.difficulty) || 'normal';
      parts.push(room.tf('ah_target_n', ahTarget));
      if (ahItems) parts.push(_t('ah_items_label'));
      parts.push(diffLabelText(ahDiff));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('ah_target_label'), 'target', [5, 7, 9].map(function(n) {
          return { value: n, label: room.tf('ah_target_n', n) };
        }), ahTarget));
        target.appendChild(optSegRow(_t('ah_items_label'), 'ahItems', [
          { value: false, label: _t('ah_items_off') },
          { value: true, label: _t('ah_items_on') }
        ], ahItems));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), ahDiff));
      });
    },

    bubblegulp: function(roomOptions, parts, builders) {
      var bgMinutes = [2, 3, 5].indexOf(Number(roomOptions.minutes)) >= 0 ? Number(roomOptions.minutes) : 3;
      var bgDiff = knownDifficulty(roomOptions.difficulty) || 'normal';
      parts.push(room.tf('bg_minutes_n', bgMinutes), diffLabelText(bgDiff));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('bg_minutes_label'), 'minutes', [2, 3, 5].map(function(n) {
          return { value: n, label: room.tf('bg_minutes_n', n) };
        }), bgMinutes));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), bgDiff));
      });
    },

    minigolf: function(roomOptions, parts, builders) {
      var mgHoles = [3, 6, 9].indexOf(Number(roomOptions.holes)) >= 0 ? Number(roomOptions.holes) : 9;
      var mgDiff = knownDifficulty(roomOptions.difficulty) || 'normal';
      parts.push(room.tf('mg_holes_n', mgHoles), diffLabelText(mgDiff));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('mg_holes_label'), 'holes', [3, 6, 9].map(function(n) {
          return { value: n, label: room.tf('mg_holes_n', n) };
        }), mgHoles));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), mgDiff));
      });
    },

    tictactoe: function(roomOptions, parts, builders) {
      var tttThree = roomOptions.tttThree === true || roomOptions.tttThree === 'true';
      var tttDiff = knownDifficulty(roomOptions.difficulty) || 'normal';
      if (tttThree) parts.push(_t('ttt_opt_three'));
      parts.push(diffLabelText(tttDiff));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('ttt_opt_three'), 'tttThree', [
          { value: false, label: _t('ttt_opt_off') },
          { value: true, label: _t('ttt_opt_on') }
        ], tttThree));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), tttDiff));
      });
    },

    gomoku: function(roomOptions, parts, builders) {
      var gkSkills = roomOptions.gkSkills === true || roomOptions.gkSkills === 'true';
      var gkRenju = !gkSkills && (roomOptions.renju === true || roomOptions.renju === 'true');
      var gkDiff = knownDifficulty(roomOptions.difficulty) || 'normal';
      if (gkSkills) parts.push(_t('gk_skills_label'));
      else if (gkRenju) parts.push(_t('gk_renju_label'));
      parts.push(diffLabelText(gkDiff));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('gk_skills_label'), 'gkSkills', [
          { value: false, label: _t('gk_skills_off') },
          { value: true, label: _t('gk_skills_on') }
        ], gkSkills));
        if (!gkSkills) {
          target.appendChild(optSegRow(_t('gk_renju_label'), 'renju', [
            { value: false, label: _t('gk_renju_off') },
            { value: true, label: _t('gk_renju_on') }
          ], gkRenju));
        }
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), gkDiff));
      });
    },

    connect4: function(roomOptions, parts, builders) {
      var c4Pop = roomOptions.c4Pop === true || roomOptions.c4Pop === 'true';
      var c4Bomb = roomOptions.c4Bomb === true || roomOptions.c4Bomb === 'true';
      var c4Diff = knownDifficulty(roomOptions.difficulty) || 'normal';
      if (c4Pop) parts.push(_t('c4_opt_pop'));
      if (c4Bomb) parts.push(_t('c4_opt_bomb'));
      parts.push(diffLabelText(c4Diff));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('c4_opt_pop'), 'c4Pop', [
          { value: false, label: _t('c4_opt_off') },
          { value: true, label: _t('c4_opt_on') }
        ], c4Pop));
        target.appendChild(optSegRow(_t('c4_opt_bomb'), 'c4Bomb', [
          { value: false, label: _t('c4_opt_off') },
          { value: true, label: _t('c4_opt_on') }
        ], c4Bomb));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), c4Diff));
      });
    },

    chinesechess: function(roomOptions, parts, builders) {
      var xqJieqi = roomOptions.xqJieqi === true || roomOptions.xqJieqi === 'true';
      var xqDiff = knownDifficulty(roomOptions.difficulty) || 'normal';
      if (xqJieqi) parts.push(_t('xq_jieqi_label'));
      parts.push(diffLabelText(xqDiff));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('xq_jieqi_label'), 'xqJieqi', [
          { value: false, label: _t('xq_jieqi_off') },
          { value: true, label: _t('xq_jieqi_on') }
        ], xqJieqi));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), xqDiff));
      });
    },

    battleship: function(roomOptions, parts, builders) {
      var bsSkills = roomOptions.bsSkills === true || roomOptions.bsSkills === 'true';
      var bsDiff = knownDifficulty(roomOptions.difficulty) || 'normal';
      if (bsSkills) parts.push(_t('bs_opt_skills'));
      parts.push(diffLabelText(bsDiff));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('bs_opt_skills'), 'bsSkills', [
          { value: false, label: _t('bs_opt_off') },
          { value: true, label: _t('bs_opt_on') }
        ], bsSkills));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), bsDiff));
      });
    },

    uno: function(roomOptions, parts, builders) {
      var unoMercy = roomOptions.unoMercy === true || roomOptions.unoMercy === 'true';
      var unoStack = unoMercy || (roomOptions.unoStack !== false && roomOptions.unoStack !== 'false');
      var unoSevenZero = unoMercy || (roomOptions.unoSevenZero === true || roomOptions.unoSevenZero === 'true');
      var unoDiff = knownDifficulty(roomOptions.difficulty) || 'normal';
      if (unoMercy) {
        parts.push(_t('uno_opt_mercy'));
      } else {
        parts.push(
          _t('uno_opt_stack') + ': ' + _t(unoStack ? 'uno_opt_on' : 'uno_opt_off'),
          unoSevenZero ? _t('uno_opt_seven_zero') : ''
        );
      }
      parts.push(diffLabelText(unoDiff));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('uno_opt_mercy'), 'unoMercy', [
          { value: false, label: _t('uno_opt_off') },
          { value: true, label: _t('uno_opt_on') }
        ], unoMercy));
        if (unoMercy) {
          target.insertAdjacentHTML('beforeend',
            '<div style="font-size:12px;color:var(--text-muted);margin:-4px 0 10px;line-height:1.5;">' + _t('uno_opt_mercy_hint') + '</div>'
          );
        } else {
          target.appendChild(optSegRow(_t('uno_opt_stack'), 'unoStack', [
            { value: false, label: _t('uno_opt_off') },
            { value: true, label: _t('uno_opt_on') }
          ], unoStack));
          target.appendChild(optSegRow(_t('uno_opt_seven_zero'), 'unoSevenZero', [
            { value: false, label: _t('uno_opt_off') },
            { value: true, label: _t('uno_opt_on') }
          ], unoSevenZero));
        }
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), unoDiff));
      });
    },

    suikabattle: function(roomOptions, parts, builders) {
      var skItems = roomOptions.suikaItems === true || roomOptions.suikaItems === 'true';
      parts.push(_t('sk_opt_items') + ': ' + _t(skItems ? 'sk_opt_on' : 'sk_opt_off'));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('sk_opt_items'), 'suikaItems', [
          { value: false, label: _t('sk_opt_off') },
          { value: true, label: _t('sk_opt_on') }
        ], skItems));
      });
    }
  };

  function buildModel() {
    var roomOptions = room.options;
    var parts = [];
    var builders = [];

    var own = GAMES[room.game];
    if (own) {
      own(roomOptions, parts, builders);
    } else if (room.info.supportsAI && room.traits().levels) {
      var curDiff = knownDifficulty(roomOptions.difficulty) || 'normal';
      parts.push(diffLabelText(curDiff));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), curDiff));
      });
    }

    if (room.isMatchGame()) {
      var bo = roomOptions.bestOf || 1;
      parts.push(_t('best_of_' + bo));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('best_of_label'), 'bestOf', [1, 3, 5].map(function(n) {
          return { value: n, label: _t('best_of_' + n) };
        }), bo));
      });
    }

    if (room.traits().hint) {
      var hints = Number.isInteger(roomOptions.hints) ? roomOptions.hints : 3;
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('hint_option'), 'hints', [0, 3, 10, -1].map(function(n) {
          return { value: n, label: _t('hint_opt_' + n) };
        }), hints));
      });
    }

    var hasOptions = builders.length > 0;
    if (hasOptions && room.phase !== 'playing') {
      var isPriv = !!roomOptions.isPrivate;
      if (isPriv) parts.push(_t('ui_private_short'));
      builders.push(function(target) {
        var privWrap = document.createElement('div');
        privWrap.className = 'ui-switch-wrap';
        privWrap.innerHTML =
          '<div class="ui-switch-row">' +
            '<div class="ui-switch-copy">' +
              '<label class="ui-switch-label" for="optIsPrivate">' + _t('private_room_checkbox') + '</label>' +
              '<span class="ui-switch-hint">' + _t('private_room_hint') + '</span>' +
            '</div>' +
            '<button type="button" id="optIsPrivate" class="ui-switch' + (isPriv ? ' is-on' : '') + '" role="switch" aria-checked="' + (isPriv ? 'true' : 'false') + '">' +
              '<span class="ui-switch-thumb" aria-hidden="true"></span>' +
            '</button>' +
          '</div>';
        var privBtn = privWrap.querySelector('#optIsPrivate');
        if (privBtn) {
          privBtn.addEventListener('click', function() {
            var next = !room.options.isPrivate;
            privBtn.setAttribute('aria-checked', next ? 'true' : 'false');
            privBtn.classList.toggle('is-on', next);
            window._setPrivate(next);
          });
        }
        target.appendChild(privWrap);
      });
    }

    return {
      hasOptions: hasOptions,
      summaryText: parts.filter(Boolean).join(' · '),
      renderControls: function(target) {
        builders.forEach(function(fn) { fn(target); });
        var doneWrap = document.createElement('div');
        doneWrap.className = 'ui-sheet-done-wrap';
        var doneBtn = document.createElement('button');
        doneBtn.type = 'button';
        doneBtn.className = 'btn btn-accent btn-sm ui-sheet-done';
        doneBtn.textContent = _t('ui_done');
        doneBtn.addEventListener('click', function() {
          if (optionsSheet) optionsSheet.close();
        });
        doneWrap.appendChild(doneBtn);
        target.appendChild(doneWrap);
      }
    };
  }

  function syncSheet(skipFocusRestore, model) {
    if (!optionsSheet) return;
    model = model || buildModel();
    if (!model.hasOptions || !room.isHost) {
      if (optionsSheet.isOpen()) optionsSheet.close();
      return;
    }

    var active = document.activeElement;
    var focusTarget = null;
    var savedTextareas = [];
    var savedScroll = skipFocusRestore ? 0 : optionsSheet.bodyEl.scrollTop;
    if (!skipFocusRestore) {
      optionsSheet.bodyEl.querySelectorAll('textarea[id]').forEach(function(ta) {
        var focused = ta === active;
        if (focused || ta.value !== ta.defaultValue) {
          savedTextareas.push({
            id: ta.id,
            value: ta.value,
            defaultValue: ta.defaultValue,
            focused: focused,
            start: focused ? ta.selectionStart : 0,
            end: focused ? ta.selectionEnd : 0
          });
        }
      });
    }
    if (!skipFocusRestore && active && optionsSheet.bodyEl.contains(active)) {
      if (active.id) {
        focusTarget = { id: active.id };
      } else {
        var seg = active.closest && active.closest('[data-opt-key]');
        if (seg) {
          var btns = Array.prototype.slice.call(seg.querySelectorAll('.ui-seg-btn'));
          focusTarget = { optKey: seg.getAttribute('data-opt-key'), idx: btns.indexOf(active) };
        } else if (active.classList && active.classList.contains('ui-sheet-done')) {
          focusTarget = { cls: 'ui-sheet-done' };
        }
      }
    }

    var wrap = document.createElement('div');
    model.renderControls(wrap);
    optionsSheet.setContent(wrap);

    savedTextareas.forEach(function(item) {
      var ta = optionsSheet.bodyEl.querySelector('#' + item.id);
      if (ta) {
        ta.defaultValue = item.defaultValue;
        ta.value = item.value;
        if (item.focused) {
          try { ta.setSelectionRange(item.start, item.end); } catch (e) {}
        }
      }
    });
    if (savedScroll) optionsSheet.bodyEl.scrollTop = savedScroll;

    if (focusTarget) {
      var nextFocus = null;
      if (focusTarget.id) {
        nextFocus = optionsSheet.bodyEl.querySelector('#' + focusTarget.id);
      } else if (focusTarget.optKey) {
        var nextSeg = optionsSheet.bodyEl.querySelector('[data-opt-key="' + focusTarget.optKey + '"]');
        if (nextSeg) {
          var nextBtns = nextSeg.querySelectorAll('.ui-seg-btn');
          nextFocus = nextBtns[focusTarget.idx] || nextSeg.querySelector('.ui-seg-btn.is-selected') || nextBtns[0];
        }
      } else if (focusTarget.cls) {
        nextFocus = optionsSheet.bodyEl.querySelector('.' + focusTarget.cls);
      }
      if (nextFocus && typeof nextFocus.focus === 'function') {
        try { nextFocus.focus({ preventScroll: true }); } catch (e) { nextFocus.focus(); }
      }
    }
  }

  function render(syncOpenSheet) {
    var optionsEl = document.getElementById('gameOptions');
    if (!optionsEl) return;
    var model = buildModel();
    if (!model.hasOptions) {
      optionsEl.style.display = 'none';
      optionsEl.innerHTML = '';
      if (optionsSheet && optionsSheet.isOpen()) optionsSheet.close();
      return;
    }

    optionsEl.style.display = 'block';
    optionsEl.style.padding = '0';
    optionsEl.style.background = 'transparent';

    if (room.isHost) {
      var existingBtn = optionsEl.querySelector('#optSummaryBtn');
      if (existingBtn) {
        var lblEl = existingBtn.querySelector('.ui-opt-summary-label');
        var valEl = existingBtn.querySelector('.ui-opt-summary-val');
        if (lblEl) lblEl.textContent = _t('game_settings');
        if (valEl) valEl.textContent = model.summaryText;
      } else {
        optionsEl.innerHTML = '';
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'optSummaryBtn';
        btn.className = 'ui-opt-summary';
        btn.innerHTML =
          '<span class="ui-opt-summary-label"></span>' +
          '<span class="ui-opt-summary-val"></span>' +
          '<span class="ui-opt-summary-chev" aria-hidden="true">›</span>';
        btn.querySelector('.ui-opt-summary-label').textContent = _t('game_settings');
        btn.querySelector('.ui-opt-summary-val').textContent = model.summaryText;
        btn.addEventListener('click', function() {
          if (document.activeElement !== btn) {
            try { btn.focus({ preventScroll: true }); } catch (e) { btn.focus(); }
          }
          var sheet = ensureSheet();
          if (sheet) sheet.open();
        });
        optionsEl.appendChild(btn);
      }
      if (syncOpenSheet && optionsSheet && optionsSheet.isOpen()) {
        syncSheet(false, model);
      }
    } else {
      if (optionsSheet && optionsSheet.isOpen()) optionsSheet.close();
      var existingRow = optionsEl.querySelector('#optSummaryRow');
      if (existingRow) {
        var rLbl = existingRow.querySelector('.ui-opt-summary-label');
        var rVal = existingRow.querySelector('.ui-opt-summary-val');
        if (rLbl) rLbl.textContent = _t('game_settings');
        if (rVal) rVal.textContent = model.summaryText;
      } else {
        optionsEl.innerHTML = '';
        var row = document.createElement('div');
        row.id = 'optSummaryRow';
        row.className = 'ui-opt-summary is-readonly';
        row.innerHTML =
          '<span class="ui-opt-summary-label"></span>' +
          '<span class="ui-opt-summary-val"></span>';
        row.querySelector('.ui-opt-summary-label').textContent = _t('game_settings');
        row.querySelector('.ui-opt-summary-val').textContent = model.summaryText;
        optionsEl.appendChild(row);
      }
    }
  }

  window._setGameOption = function(key, value) {
    room.options[key] = value;
    room.send('set_option', { key, value });
    try {
      const saved = JSON.parse(localStorage.getItem('gn_opts_' + room.game) || '{}') || {};
      saved[key] = value;
      localStorage.setItem('gn_opts_' + room.game, JSON.stringify(saved));
    } catch (e) {}
    render(key === 'mahjongMode' || key === 'unoMercy' || key === 'gkSkills');
    if (key === 'difficulty' && room.phase !== 'playing') room.refresh(); // the seat cards show it
  };

  window._setPrivate = function(checked) {
    room.options.isPrivate = !!checked;
    room.send('set_private', { isPrivate: !!checked });
    render(false);
  };

  window._tdCollectDecks = function() {
    var arr = [];
    document.querySelectorAll('.td-deck:checked').forEach(function(cb) { arr.push(cb.value); });
    if (arr.length === 0) arr = ['icebreaker'];
    window._setGameOption('enabledDecks', arr);
  };

  window._tdSaveCustom = function() {
    var truths = document.getElementById('optTdTruths');
    var dares = document.getElementById('optTdDares');
    window._setGameOption('customTruths', truths ? truths.value : '');
    window._setGameOption('customDares', dares ? dares.value : '');
    if (document.querySelector('.td-deck[value="custom"]:checked')) window._tdCollectDecks();
  };

  // drawguess: 收集勾选的词库分类（数组直接作为 option value 保存）
  window._dgCollectCats = function() {
    var arr = [];
    document.querySelectorAll('.dg-cat:checked').forEach(function(cb) { arr.push(cb.value); });
    window._setGameOption('categories', arr);
  };

  function closeSheet() {
    if (optionsSheet && optionsSheet.isOpen()) optionsSheet.close();
  }

  return { render: render, closeSheet: closeSheet, difficultyLevels: difficultyLevels, knownDifficulty: knownDifficulty, diffLabelText: diffLabelText };
};
