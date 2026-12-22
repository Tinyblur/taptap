/*!
 * 《余火誓约 EMBER VOW》v1.2 章节世界构建：把 config.chapters 定义转成 Game 运行时 world。
 * 提供：AV.Chapters.list / get / buildWorld / chapterIds。
 */
(function (global) {
  'use strict';
  var AV = global.AV = global.AV || {};

  function chapters() {
    var c = AV.CONFIG || {};
    return Array.isArray(c.chapters) ? c.chapters : [];
  }
  function list() { return chapters().slice(); }
  function get(id) {
    var arr = chapters();
    for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i];
    return null;
  }
  function chapterIds() { return chapters().map(function (c) { return c.id; }); }

  function buildWorld(chapterOrId) {
    var ch = (typeof chapterOrId === 'string') ? get(chapterOrId) : chapterOrId;
    if (!ch) ch = chapters()[0];
    if (!ch) return null;
    var arena = null;
    if (ch.midBossSpawn && ch.midBossSpawn.arena) {
      arena = Object.assign({ center: Math.round((ch.midBossSpawn.arena.left + ch.midBossSpawn.arena.right) / 2), gateX: ch.midBossSpawn.arena.left, bossX: ch.midBossSpawn.x }, ch.midBossSpawn.arena);
    }
    if (ch.arena) arena = Object.assign({}, ch.arena, { gateX: ch.arena.gateX !== undefined ? ch.arena.gateX : ch.arena.left });
    if (!arena && ch.requireElite) {
      var spawns = Array.isArray(ch.enemySpawns) ? ch.enemySpawns : [];
      for (var si = 0; si < spawns.length; si++) {
        var edef = (AV.CONFIG && AV.CONFIG.enemies) ? AV.CONFIG.enemies[spawns[si].type] : null;
        if (edef && edef.boss && edef.arena) {
          arena = Object.assign({ center: Math.round((edef.arena.left + edef.arena.right) / 2), gateX: edef.arena.left, bossX: spawns[si].x, trigger: edef.arena.left + 8 }, edef.arena);
          break;
        }
      }
    }
    if (!arena) arena = { left: ch.width, right: ch.width, trigger: ch.width + 999, center: ch.width, gateX: ch.width, bossX: ch.width };
    var spawns = Array.isArray(ch.enemySpawns) ? ch.enemySpawns.slice() : [];
    var cps = (ch.checkpoints || []).map(function (cp, idx) {
      return Object.assign({ index: idx, zone: ch.name }, cp);
    });
    return {
      chapterId: ch.id, chapterIndex: ch.index, theme: ch.theme, bg: ch.bg, music: ch.music,
      palette: ch.palette || null,
      width: ch.width, height: 270, groundY: ch.groundY || 210,
      viewMinWidth: 480, viewMaxWidth: ch.viewWidth || 560,
      spawnX: ch.spawnX || 108,
      clearX: ch.clearX || ch.width - 40,
      camera: { lookAhead: 18, smooth: 6.5, bossCenter: arena.bossX || Math.round(ch.width / 2) },
      bossArena: arena,
      interactRadius: 34, checkpointRadius: 40, loreRadius: 34, corpseRadius: 46,
      checkpoints: cps,
      zones: ch.zones || [{ id: ch.id + '_zone', name: ch.name, subtitle: ch.subtitle || '', start: 0, end: ch.width, theme: ch.theme }],
      lore: ch.lore || [],
      enemySpawns: spawns,
      waves: ch.waves || null,
      bossSpawn: ch.bossSpawn || null,
      midBossSpawn: ch.midBossSpawn || null,
      hazards: ch.hazards || [],
      requireElite: ch.requireElite || null,
      requireMidBoss: ch.requireMidBoss || null,
      requireBoss: !!ch.requireBoss,
      firstClear: ch.firstClear || null,
      repeatMaterials: ch.repeatMaterials || null,
      sLine: ch.sLine || 180, aLine: ch.aLine || 300,
      enemyDamageMul: ch.enemyDamageMul || 1,
      enemyHpMul: ch.enemyHpMul || 1,
      recPower: ch.recPower || null
    };
  }

  AV.Chapters = { list: list, get: get, buildWorld: buildWorld, chapterIds: chapterIds };
  if (typeof module !== 'undefined' && module.exports) module.exports = AV.Chapters;
})(typeof window !== 'undefined' ? window : globalThis);
