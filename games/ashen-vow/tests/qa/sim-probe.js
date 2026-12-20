'use strict';
const path = require('path');
const base = path.join(__dirname, '..', '..', 'src');
['config.js','render/pixel-font.js','game/fx.js','core/analytics.js','core/storage.js','core/progression.js','core/ads.js','core/revive-fsm.js','game/boss-ai.js','game/enemies.js','game/player.js','game/game.js','audio/audio.js','render/pixel-art.js'].forEach(f => require(path.join(base, f)));
const AV = globalThis.AV;
function FakeInput(){ this.down={}; this.pressed={}; }
FakeInput.prototype.consume=function(a){ if(this.pressed[a]){this.pressed[a]=false;return true;} return false; };
FakeInput.prototype.isDown=function(a){ return !!this.down[a]; };
FakeInput.prototype.axis=function(){ return (this.down.right?1:0)-(this.down.left?1:0); };
FakeInput.prototype.tap=function(a){ this.pressed[a]=true; };
FakeInput.prototype.hold=function(a,on){ this.down[a]=!!on; };
const input = new FakeInput();
const save = AV.defaultSave(1000);
save.consent='granted';
const game = new AV.Game({input, save, adPolicy: new AV.AdPolicy({now: ()=> Date.now()})});
game.viewW = 584; game.beginJourney('new');
console.log('start', JSON.stringify(game.getSnapshot().player));
input.hold('right', true);
for (let i=0;i<60;i++) game.update(1/60);
input.hold('right', false);
console.log('after 1s walk', game.player.x, 'husk_1', game.enemies.list[0].x, 'aggro', game.enemies.list[0].aggro);
// move toward enemy and attack
let steps=0;
while (game.state==='playing' && !game.player.isDead() && steps < 1200 && game.enemies.list[0].hp > 0) {
  const e = game.enemies.list[0]; const dx = e.x - game.player.x;
  if (dx > 40) input.hold('right', true); else if (dx < 28) input.hold('left', true); else { input.hold('right', false); input.hold('left', false); }
  if (dx <= 46 && game.player.state==='idle') input.tap('light');
  game.update(1/60); steps++;
}
input.hold('right', false); input.hold('left', false);
console.log('after fight vs husk_1', JSON.stringify({steps, state: game.state, php: game.player.hp, px: game.player.x, e: {hp: game.enemies.list[0].hp, dead: game.enemies.list[0].dead, state: game.enemies.list[0].state}, souls: game.progress.souls, combo: game.combo.count, ach: Object.keys(game.progress.achievements), errs: []}));
// print acolyte and husk2 states
console.log(game.enemies.list.slice(0,4).map(e=>({t:e.type,x:Math.round(e.x),hp:e.hp,dead:e.dead,st:e.state,agg:e.aggro,ac:Math.round(e.attackCooldown*10)/10})));
