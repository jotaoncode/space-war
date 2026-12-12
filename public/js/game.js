
/**
 * Player
 */
var Player = function (game) {
  this.alive = true;
  game.spaceShip.anchor.setTo(0.5, 0.5);
  game.physics.enable(game.spaceShip, Phaser.Physics.ARCADE);
};
var youloose = false;
var score = 0;
var enemiesCoverage = 0.04; // part of the screen covered by the enemies of a wave
var enemyColumnWidth = 3;   // minimum space for each enemy in a row, in enemy widths
var enemyRowHeight = 3;     // distance between rows, in enemy heights
var timeBetweenWaves = 1500;
var timeToRetry = 1000; // from losing a life to the wave being announced again
var maxLives = 3;
var shipScale = 0.5; // size of the player and the enemies, compared to their images

// From looking forward to completely turned to the left. The right is the same mirrored.
// Number 27 is not used, its drawing is smaller than the others.
var shipFrames = Phaser.Animation.generateFrameNames('space_ship_', 1, 26, '.png', 2).concat('space_ship_28.png');
var shipTurnTime = 0.3; // seconds to turn completely

// Dodging: the ship goes below the others for a moment, nothing hits it and it can not fire
var dodgeDuration = 600; // milliseconds
var dodgeWait = 1000;    // from the end of one to the next one
var dodgeDepth = 0.4;    // how much smaller it looks when it is below

/**
 * Waves, in order. Every wave is a bit faster than the previous one.
 *  speed:        initial speed going down (pixels/second)
 *  acceleration: how quickly they speed up while going down
 *  sideSpeed:    speed going left and right, 0 to go straight down
 *  sideRange:    how far they go to each side from where they appeared (pixels)
 *  shooters:     enemies that fire at the player (yellow), with the kind of shot of each one:
 *                'single', 'double', 'triple' or 'spiral'
 *  kamikazes:    how many enemies throw themselves at the player (red)
 * Shooters and kamikazes are for waves of 5 enemies, see getAttackers for bigger ones.
 */
var waves = [
  { speed: 40,  acceleration: 10, sideSpeed: 0,   sideRange: 0,   shooters: ['single'],            kamikazes: 0 },
  { speed: 50,  acceleration: 12, sideSpeed: 0,   sideRange: 0,   shooters: ['single'],            kamikazes: 1 },
  { speed: 55,  acceleration: 14, sideSpeed: 50,  sideRange: 60,  shooters: ['double'],            kamikazes: 0 },
  { speed: 70,  acceleration: 16, sideSpeed: 0,   sideRange: 0,   shooters: ['double'],            kamikazes: 1 },
  { speed: 75,  acceleration: 18, sideSpeed: 70,  sideRange: 80,  shooters: ['single', 'double'],  kamikazes: 1 },
  { speed: 90,  acceleration: 20, sideSpeed: 0,   sideRange: 0,   shooters: ['triple'],            kamikazes: 1 },
  { speed: 95,  acceleration: 22, sideSpeed: 90,  sideRange: 100, shooters: ['spiral'],            kamikazes: 1 },
  { speed: 110, acceleration: 24, sideSpeed: 0,   sideRange: 0,   shooters: ['double', 'triple'],  kamikazes: 2 },
  { speed: 115, acceleration: 26, sideSpeed: 110, sideRange: 120, shooters: ['single', 'spiral'],  kamikazes: 1 },
  { speed: 130, acceleration: 28, sideSpeed: 130, sideRange: 150, shooters: ['triple', 'spiral'],  kamikazes: 2 }
];

/**
 * Levels. Winning takes the player to the next level, losing all the lives goes back to the first one.
 */
var level = 1;
var extraWavesPerLevel = 2;
var firstLevelHardness = 1.45; // multiplies the speeds of the waves
var hardnessPerLevel = 0.15;   // added to it on every new level

var enemyFireDelay = 2000;   // milliseconds between shots of the same enemy
var enemyBulletSpeed = 220;
// Degrees away from the player of every bullet fired at the same time
var shotAngles = { single: [0], spiral: [0], double: [-15, 15], triple: [-20, 0, 20] };

// The same for the player, who can take packages to change the kind of shot
var playerShotAngles = { single: [0], spiral: [0], double: [-5, 5], triple: [-12, 0, 12] };
var playerFireDelay = { single: 200, double: 200, triple: 250, spiral: 200 }; // milliseconds
var playerBulletSpeed = 400;
var packageChance = 0.2; // how often a destroyed enemy leaves one
// The bigger the weight, the more often it is that kind
var packages = {
  double: { weight: 3, color: '#0b5d4a', border: '#5dffce' },
  triple: { weight: 3, color: '#0b5d4a', border: '#5dffce' },
  spiral: { weight: 3, color: '#0b5d4a', border: '#5dffce' },
  shield: { weight: 3, color: '#0d4f8c', border: '#6cc4ff' }, // survive one shot
  chaos:  { weight: 3, color: '#4f2596', border: '#c79bff' }, // enemies lose control when hit
  life:   { weight: 2, color: '#86205f', border: '#ff9ade' }  // recover a lost life
};

// Enemies out of control go against another one that is near, or anywhere if there is none
var chaosShots = 3;   // how many shots of the player have this effect, for each package
var chaosDistance = 350;
var chaosSpeed = 350;
var chaosError = 15;  // degrees, they do not always hit
var chaosTime = 1200; // milliseconds until they explode anyway
var chaosBulletTint = 0xdd66ff;
var packageSpeed = 120;
var packageSize = 32;

// The spiral shot is only one bullet, that makes circles while it goes forward
var spiralRadius = 35;
var spiralAdvance = 65;      // how much it goes forward on every circle
var spiralSpeed = 0.6;       // going forward, compared to the other shots
var kamikazeSpeed = 260;
var kamikazeDiveY = 100;     // how far down they come before throwing themselves

// How much shooters and kamikazes grow on bigger waves: 0 they do not, 1 as much as the enemies
var attackersGrowth = 0.25;
var getAttackers = function (attackers, enemies) {
  return Math.round(attackers * (1 + attackersGrowth * (enemies / 5 - 1)));
};

var enemyTints = { normal: 0xffffff, shooter: 0xffdd44, kamikaze: 0xff5555 };

// Level 1 plays every wave once. Next levels repeat the hardest ones at the end.
var getWavesForLevel = function (level) {
  var extraWaves = extraWavesPerLevel * (level - 1);
  var result = waves.slice();
  for (var i = 0; i < extraWaves; i++) {
    result.push(waves[waves.length - 2 + (i % 2)]);
  }
  return result;
};

// The game is at least 800x600 and grows to have the same shape as the space in
// the page. Then it is scaled, so it fills that space without being distorted.
var getGameSize = function () {
  var space = document.getElementById('game').getBoundingClientRect();
  var scale = Math.min(space.width / 800, space.height / 600);
  if (!scale) {
    return { width: 800, height: 600 };
  }
  return { width: Math.round(space.width / scale), height: Math.round(space.height / scale) };
};

// Crossing the screen takes the same time no matter how wide it is
var getShipSpeed = function (worldWidth) {
  return 300 * worldWidth / 800;
};

var SpaceWar = {
  particleTextures: []
};

var Enemy = function (game) {
  var x = game.world.randomX;
  var y = game.world.randomY;
};

SpaceWar.Preloader = function () {};

SpaceWar.Preloader.prototype = {
  preload: function () {
    this.load.atlas('stars', 'assets/images/stars.png', 'assets/images/stars.json');
    this.load.atlas('spaceShip', 'assets/images/space_ship.png', 'assets/images/space_ship.json');
    this.load.image('enemy', 'assets/images/enemy.png');
    this.load.image('bullet', 'assets/images/bullet.png');
    this.load.spritesheet('kaboom', 'assets/images/explosion.png', 64, 64, 23);
  },
  init: function () {
    this.input.maxPointers = 1;
    this.scale.scaleMode = Phaser.ScaleManager.EXACT_FIT;
  },
  create: function () {
    this.state.start('SpaceWar.Game');
  }
};

SpaceWar.Game = function () {
    this.startNewGame();
    this.scoreText = null;

    this.speed = 300;
    this.lazerSpeed = 100;

    this.player = null;
    this.scoreText = null;
    //this.enemies = [];

    this.lazers = null;
    this.emitter = null;
    this.bulletTime = 0;
};
SpaceWar.Game.prototype = {
  // What is kept from one level to the next one
  startNewGame: function () {
    level = 1;
    this.lives = maxLives;
    this.score = 0;
    this.shot = 'single';
    this.shielded = false;
    this.chaosShots = 0;
  },
  create: function () {
    var restartButton, fullScreenButton;
    this.land = game.add.tileSprite(0, 0, this.world.width, this.world.height, 'stars', 'stars.png');
    this.land.tint = 0x6666aa; // darker, so the stars do not distract from the shots
    this.stage.backgroundColor = '#000055'; // same as the tinted image, it is seen between the tiles
    //PLAYER, before the enemies to be drawn below them when it dodges
    this.spaceShip = this.add.sprite(this.world.centerX, this.world.height - 100, 'spaceShip', shipFrames[0]);
    this.spaceShip.scale.setTo(shipScale, shipScale);
    this.player = new Player(this);
    this.spaceShip.body.syncBounds = true; // it is narrower when it turns
    this.cursors = this.input.keyboard.createCursorKeys();

    //ENEMIES
    this.enemies = this.add.group();
    this.enemies.enableBody = true;
    this.enemies.physicsBodyType = Phaser.Physics.ARCADE;

    // BULLETS
    this.bullets = this.createBullets();
    this.enemyBullets = this.createBullets();
    this.enemyBullets.setAll('tint', 0xff5555);

    // PACKAGES
    this.packages = this.add.group();
    this.packages.enableBody = true;
    this.packages.physicsBodyType = Phaser.Physics.ARCADE;
    this.packageImages = {};
    Object.keys(packages).forEach(function (kind) {
      this.packageImages[kind] = this.drawPackage(kind);
    }, this);

    // SHIELD
    this.shield = this.add.sprite(0, 0, this.drawShield());
    this.shield.anchor.setTo(0.5, 0.5);
    this.shield.scale.setTo(0.5, 0.5);
    this.shield.visible = this.shielded;

    // Explosion
    this.explosions = game.add.group();
    for(var i = 0; i < 30; i++) {
      var explosionAnimation = this.explosions.create(0, 0, 'kaboom', [0], false);
      explosionAnimation.anchor.setTo(0.5, 0.5);
      explosionAnimation.animations.add('kaboom');
    }

    // update() fires while it is held, onDown is for taps shorter than a frame
    this.fireButton = this.input.keyboard.addKey(Phaser.Keyboard.SPACEBAR);
    this.fireButton.onDown.add(this.shootBullet, this);
    this.input.keyboard.addKey(Phaser.Keyboard.SHIFT).onDown.add(this.dodge, this);
    restartButton = this.input.keyboard.addKey(Phaser.Keyboard.R);
    restartButton.onDown.add(this.restart, this);
    fullScreenButton = this.input.keyboard.addKey(Phaser.Keyboard.F);
    fullScreenButton.onDown.add(this.toggleFullScreen, this);
    // Let the browser keep its own shortcuts, like ctrl+R and ctrl+F
    this.input.keyboard.removeKeyCapture(Phaser.Keyboard.R);
    this.input.keyboard.removeKeyCapture(Phaser.Keyboard.F);
    this.spaceShip.body.collideWorldBounds = true;

    // WAVES
    this.waveText = this.add.text(this.world.centerX, 250, '', { font: 'bold 48px sans-serif', fill: '#ffffff', align: 'center' });
    this.waveText.anchor.setTo(0.5, 0.5);
    document.getElementById('level').innerHTML = level;
    document.getElementById('score').innerHTML = this.score;
    this.showLives();
    this.announceWave();
  },
  createBullets: function () {
    var bullets = this.add.group();
    bullets.enableBody = true;
    bullets.physicsBodyType = Phaser.Physics.ARCADE;
    bullets.createMultiple(100, 'bullet');
    bullets.setAll('anchor.x', 0.5);
    bullets.setAll('anchor.y', 0.5);
    bullets.setAll('outOfBoundsKill', true);
    bullets.setAll('checkWorldBounds', true);
    bullets.forEach(function (bullet) {
      // They fly in any direction and bodies do not rotate, so use a small square
      bullet.body.setSize(12, 12);
    });
    return bullets;
  },
  // A box with the shape of the shot inside. Twice the size, to look sharp on big screens
  drawPackage: function (kind) {
    var size = packageSize * 2;
    var image = this.make.bitmapData(size, size);
    var context = image.ctx;
    context.fillStyle = packages[kind].color;
    context.strokeStyle = packages[kind].border;
    context.lineWidth = 4;
    context.fillRect(2, 2, size - 4, size - 4);
    context.strokeRect(2, 2, size - 4, size - 4);
    context.strokeStyle = '#ffffff';
    context.lineWidth = kind === 'spiral' || kind === 'chaos' ? 4 : 6;
    context.lineCap = 'round';
    context.beginPath();
    if (kind === 'spiral') {
      // Two circles of its path, from the bottom to the top
      for (var turn = 0; turn <= 2.5; turn += 0.02) {
        context.lineTo(size * (0.5 + 0.2 * Math.sin(turn * 2 * Math.PI)),
          size * (0.68 - 0.15 * turn + 0.14 * Math.cos(turn * 2 * Math.PI)));
      }
    } else if (kind === 'life') {
      context.fillStyle = '#ffffff';
      context.moveTo(size * 0.5, size * 0.76);
      context.bezierCurveTo(size * 0.05, size * 0.45, size * 0.3, size * 0.1, size * 0.5, size * 0.36);
      context.bezierCurveTo(size * 0.7, size * 0.1, size * 0.95, size * 0.45, size * 0.5, size * 0.76);
      context.fill();
    } else if (kind === 'chaos') {
      // An explosion
      for (var point = 0; point < 16; point++) {
        var distance = size * (point % 2 ? 0.16 : 0.34);
        context.lineTo(size / 2 + Math.sin(point * Math.PI / 8) * distance,
          size / 2 - Math.cos(point * Math.PI / 8) * distance);
      }
      context.closePath();
    } else if (kind === 'shield') {
      context.moveTo(size * 0.5, size * 0.2);
      context.lineTo(size * 0.76, size * 0.3);
      context.quadraticCurveTo(size * 0.76, size * 0.65, size * 0.5, size * 0.8);
      context.quadraticCurveTo(size * 0.24, size * 0.65, size * 0.24, size * 0.3);
      context.closePath();
    } else {
      // Wider angles than the real ones, to be recognized at this size
      (kind === 'double' ? [-18, 18] : [-32, 0, 32]).forEach(function (degrees) {
        var angle = Phaser.Math.degToRad(degrees);
        var bottom = size * 0.85;
        context.moveTo(size / 2 + Math.sin(angle) * size * 0.25, bottom - Math.cos(angle) * size * 0.25);
        context.lineTo(size / 2 + Math.sin(angle) * size * 0.65, bottom - Math.cos(angle) * size * 0.65);
      });
    }
    context.stroke();
    image.dirty = true;
    return image;
  },
  // A bubble around the ship. Also twice the size
  drawShield: function () {
    var radius = 100;
    var image = this.make.bitmapData(radius * 2, radius * 2);
    var context = image.ctx;
    context.beginPath();
    context.arc(radius, radius, radius - 4, 0, 2 * Math.PI);
    context.fillStyle = 'rgba(108, 196, 255, 0.15)';
    context.fill();
    context.strokeStyle = '#6cc4ff';
    context.lineWidth = 5;
    context.stroke();
    image.dirty = true;
    return image;
  },
  gainShield: function () {
    this.shielded = true;
    this.tweens.removeFrom(this.shield); // the previous one could still be fading
    this.shield.alpha = 1;
    this.shield.visible = true;
  },
  loseShield: function () {
    this.shielded = false;
    this.add.tween(this.shield).to({ alpha: 0 }, 300, Phaser.Easing.Linear.None, true);
  },
  showLives: function () {
    var icons = document.querySelectorAll('#lives img');
    for (var i = 0; i < icons.length; i++) {
      icons[i].className = i < this.lives ? '' : 'lost';
    }
    document.getElementById('lives').title = 'Lives: ' + this.lives;
  },
  // The page changed its size, everything else adapts through the world bounds
  fitToWorld: function () {
    this.land.width = this.world.width;
    this.land.height = this.world.height;
    this.waveText.x = this.world.centerX;
    this.speed = getShipSpeed(this.world.width);
  },
  toggleFullScreen: function (key) {
    if (key.ctrlKey || key.event.metaKey) {
      return;
    }
    // The whole page and not only the canvas, to keep the bar visible
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else if (document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen();
    }
  },
  restart: function () {
    if (!this.gameOver) {
      return;
    }
    if (youloose) {
      this.startNewGame();
    } else {
      level++;
    }
    this.state.restart();
  },
  endGame: function (message) {
    this.gameOver = true;
    this.waveText.setText(message);
    this.waveText.visible = true;
  },
  announceWave: function (message) {
    this.waveInProgress = false;
    this.waveText.setText('Wave ' + (this.wave + 1) + (message ? '\n' + message : ''));
    this.waveText.visible = true;
    document.getElementById('wave').innerHTML = (this.wave + 1) + '/' + this.waves.length;
    this.waveTimer = this.time.events.add(timeBetweenWaves, this.startWave, this);
  },
  // After losing a life, the same wave from its beginning
  retryWave: function () {
    this.enemies.callAll('kill');
    this.bullets.callAll('kill');
    this.enemyBullets.callAll('kill');
    this.packages.callAll('kill');
    this.shipTurn = 0;
    this.dodgeTime = 0; // left of the current one
    this.timeToDodge = 0; // until it can be done again
    this.spaceShip.reset(this.world.centerX, this.world.height - 100);
    this.announceWave(this.lives === 1 ? 'Last life' : this.lives + ' lives left');
  },
  // As many enemies as needed to cover the same part of any screen
  getEnemyQuantity: function (enemyWidth, enemyHeight) {
    return Math.round(this.world.width * this.world.height * enemiesCoverage / (enemyWidth * enemyHeight));
  },
  // Where every enemy of a wave appears, in rows. Odd rows go in the gaps of the even ones
  getEnemyPlaces: function (quantity, enemyWidth, enemyHeight) {
    var maxColumns = Math.floor(this.world.width / (enemyWidth * enemyColumnWidth));
    var rows = Math.ceil(quantity / maxColumns);
    var columns = Math.ceil(quantity / rows);
    var columnWidth = this.world.width / (columns + (rows > 1 ? 0.5 : 0));
    var places = [];
    var row, i;
    for (i = 0; i < quantity; i++) {
      row = Math.floor(i / columns);
      places.push({
        x: columnWidth * (i % columns + (row % 2) / 2) + (columnWidth - enemyWidth) / 2,
        rowY: -row * enemyHeight * enemyRowHeight
      });
    }
    return Phaser.ArrayUtils.shuffle(places);
  },
  startWave: function () {
    var wave = this.waves[this.wave];
    var image = this.cache.getImage('enemy');
    var enemyWidth = image.width * shipScale;
    var enemyHeight = image.height * shipScale;
    var quantity = this.getEnemyQuantity(enemyWidth, enemyHeight);
    var places = this.getEnemyPlaces(quantity, enemyWidth, enemyHeight);
    var shooters = getAttackers(wave.shooters.length, quantity);
    var kamikazes = getAttackers(wave.kamikazes, quantity);
    var enemy, i;
    this.waveText.visible = false;
    for (i = 0; i < quantity; i++) {
      enemy = this.enemies.getFirstExists(false) || this.enemies.create(0, 0, 'enemy');
      enemy.scale.setTo(shipScale, shipScale);
      enemy.body.updateBounds(); // reset() would leave the body with the size of the image
      if (i < shooters) {
        enemy.kind = 'shooter';
        enemy.shot = wave.shooters[i % wave.shooters.length];
      } else if (i < shooters + kamikazes) {
        enemy.kind = 'kamikaze';
      } else {
        enemy.kind = 'normal';
      }
      enemy.tint = enemyTints[enemy.kind];
      this.placeEnemy(enemy, places[i].x, places[i].rowY);
    }
    this.waveInProgress = true;
  },
  // Puts an enemy above the screen, moving as the current wave says
  placeEnemy: function (enemy, x, rowY) {
    var wave = this.waves[this.wave];
    x = Math.min(x, this.world.width - enemy.width); // the screen could be smaller now
    enemy.reset(x, (rowY || 0) - 200 + this.rnd.realInRange(0, 100));
    enemy.startX = x;
    enemy.diving = false;
    enemy.outOfControl = false;
    enemy.anchor.setTo(0, 0);
    enemy.rotation = 0;
    enemy.timeToFire = this.rnd.realInRange(0, enemyFireDelay / 2);
    enemy.body.velocity.y = wave.speed * this.hardness;
    enemy.body.acceleration.y = wave.acceleration * this.hardness;
    enemy.body.velocity.x = wave.sideSpeed * this.hardness * this.rnd.pick([-1, 1]);
  },
  moveEnemy: function (enemy) {
    var wave = this.waves[this.wave];
    if (enemy.outOfControl) {
      this.moveOutOfControl(enemy);
      return;
    }
    // The ones that got past the player come back from the top
    if (enemy.y > this.world.height || enemy.x < -enemy.width || enemy.x > this.world.width) {
      this.placeEnemy(enemy, enemy.startX);
      return;
    }
    if (enemy.diving) {
      return;
    }
    if (wave.sideSpeed) {
      if (enemy.x <= Math.max(0, enemy.startX - wave.sideRange)) {
        enemy.body.velocity.x = wave.sideSpeed * this.hardness;
      } else if (enemy.x >= Math.min(this.world.width - enemy.width, enemy.startX + wave.sideRange)) {
        enemy.body.velocity.x = -wave.sideSpeed * this.hardness;
      }
    }
    // Only attack while the player is below
    if (!this.spaceShip.alive || enemy.y + enemy.height > this.spaceShip.y) {
      return;
    }
    if (enemy.kind === 'kamikaze' && enemy.y >= kamikazeDiveY) {
      this.dive(enemy);
    } else if (enemy.kind === 'shooter' && enemy.y >= 0) {
      enemy.timeToFire -= this.time.physicsElapsedMS;
      if (enemy.timeToFire <= 0) {
        enemy.timeToFire = enemyFireDelay / this.hardness;
        this.enemyShoot(enemy);
      }
    }
  },
  // Goes straight to where the player is now, so it can be dodged
  dive: function (enemy) {
    enemy.diving = true;
    enemy.body.acceleration.y = 0;
    this.physics.arcade.moveToXY(enemy, this.spaceShip.x - enemy.width / 2,
      this.spaceShip.y - enemy.height / 2, kamikazeSpeed * this.hardness);
  },
  enemyShoot: function (enemy) {
    var x = enemy.x + enemy.width / 2;
    var y = enemy.y + enemy.height;
    var direction = Math.atan2(this.spaceShip.y - y, this.spaceShip.x - x);
    this.fire(this.enemyBullets, enemy.shot, shotAngles, x, y, direction, enemyBulletSpeed * this.hardness);
  },
  // Fires all the bullets of a shot of the player or an enemy
  fire: function (bullets, shot, angles, x, y, direction, speed, chaos) {
    this.shotNumber++;
    angles[shot].forEach(function (degrees) {
      var bullet = bullets.getFirstExists(false);
      if (!bullet) {
        return;
      }
      bullet.reset(x, y);
      bullet.shotNumber = this.shotNumber;
      if (bullets === this.bullets) {
        bullet.chaos = chaos;
        bullet.tint = chaos ? chaosBulletTint : 0xffffff;
      }
      bullet.spiral = shot === 'spiral';
      bullet.direction = direction + Phaser.Math.degToRad(degrees);
      bullet.speed = speed * (bullet.spiral ? spiralSpeed : 1);
      bullet.turned = Math.PI; // starts behind the center of the circle
      this.moveBullet(bullet);
    }, this);
  },
  moveBullet: function (bullet) {
    var velocity = bullet.body.velocity;
    var turnSpeed, angle;
    velocity.set(Math.cos(bullet.direction) * bullet.speed, Math.sin(bullet.direction) * bullet.speed);
    if (bullet.spiral) {
      // Going forward plus going around
      turnSpeed = 2 * Math.PI * bullet.speed / spiralAdvance; // radians per second
      angle = bullet.direction + bullet.turned;
      velocity.x -= Math.sin(angle) * turnSpeed * spiralRadius;
      velocity.y += Math.cos(angle) * turnSpeed * spiralRadius;
      bullet.turned += turnSpeed * this.time.physicsElapsed;
    }
    bullet.rotation = Math.atan2(velocity.y, velocity.x) + Math.PI / 2;
  },
  hitToEnemy: function (bullet, enemy) {
    // Several bullets can touch the same enemy at the same time
    if (!bullet.alive || !enemy.alive) {
      return;
    }
    bullet.kill();
    if (!enemy.outOfControl && bullet.chaos) {
      this.loseControl(enemy, bullet.shotNumber);
    } else if (!enemy.outOfControl || bullet.shotNumber !== enemy.hitBy) {
      // The other bullets of the shot that made it lose control are part of the same hit
      this.destroyEnemy(enemy);
    }
  },
  destroyEnemy: function (enemy) {
    var x = enemy.body.position.x + enemy.body.width / 2;
    var y = enemy.body.position.y + enemy.body.height / 2;
    enemy.kill();
    this.score++;
    document.getElementById('score').innerHTML = this.score;
    this.explode(x, y);
    if (this.rnd.frac() < packageChance) {
      this.leavePackage(this.choosePackage(), x, y);
    }
  },
  loseControl: function (enemy, shotNumber) {
    var near = this.enemies.children.filter(function (other) {
      return other !== enemy && other.alive && !other.outOfControl && other.y + other.height > 0 &&
        this.physics.arcade.distanceBetween(enemy, other) < chaosDistance;
    }, this);
    var target = this.rnd.pick(near);
    var direction = this.rnd.realInRange(-Math.PI, Math.PI);
    if (target) {
      direction = this.physics.arcade.angleBetween(enemy, target) +
        Phaser.Math.degToRad(this.rnd.realInRange(-chaosError, chaosError));
    }
    enemy.outOfControl = true;
    enemy.hitBy = shotNumber;
    enemy.timeToExplode = chaosTime;
    // To spin around its center
    enemy.anchor.setTo(0.5, 0.5);
    enemy.x += enemy.width / 2;
    enemy.y += enemy.height / 2;
    enemy.body.angularVelocity = 720 * this.rnd.pick([-1, 1]);
    enemy.body.acceleration.y = 0;
    enemy.body.velocity.set(Math.cos(direction) * chaosSpeed, Math.sin(direction) * chaosSpeed);
  },
  moveOutOfControl: function (enemy) {
    var crashed = this.enemies.children.filter(function (other) {
      return other !== enemy && other.alive && other.body.position.y + other.body.height > 0 &&
        this.physics.arcade.intersects(enemy.body, other.body);
    }, this);
    enemy.timeToExplode -= this.time.physicsElapsedMS;
    if (crashed.length > 0 || enemy.timeToExplode <= 0) {
      crashed.forEach(this.destroyEnemy, this);
      this.destroyEnemy(enemy);
    }
  },
  explode: function (x, y) {
    var explosionAnimation = this.explosions.getFirstExists(false);
    if (explosionAnimation) {
      explosionAnimation.reset(x, y);
      explosionAnimation.play('kaboom', 30, false, true);
    }
  },
  choosePackage: function () {
    var options = [];
    Object.keys(packages).forEach(function (kind) {
      // Only what the player can use
      if ((kind === 'life' && this.lives >= maxLives) || (kind === 'shield' && this.shielded) ||
          (kind === 'chaos' && this.chaosShots > 0)) {
        return;
      }
      for (var i = 0; i < packages[kind].weight; i++) {
        options.push(kind);
      }
    }, this);
    return this.rnd.pick(options);
  },
  leavePackage: function (kind, x, y) {
    var item = this.packages.getFirstExists(false) || this.packages.create(0, 0, this.packageImages[kind]);
    item.loadTexture(this.packageImages[kind]);
    item.kind = kind;
    item.anchor.setTo(0.5, 0.5);
    item.scale.setTo(0.5, 0.5);
    item.body.updateBounds(); // reset() would leave the body with the size of the image
    item.checkWorldBounds = true;
    item.outOfBoundsKill = true;
    item.reset(x, y);
    item.body.velocity.y = packageSpeed;
  },
  takePackage: function (player, item) {
    item.kill();
    if (item.kind === 'life') {
      this.lives = Math.min(maxLives, this.lives + 1);
      this.showLives();
    } else if (item.kind === 'shield') {
      this.gainShield();
    } else if (item.kind === 'chaos') {
      this.chaosShots = chaosShots;
    } else {
      this.shot = item.kind;
    }
  },
  shootBullet: function () {
    if (this.spaceShip.alive && this.dodgeTime <= 0 && this.time.now > this.bulletTime) {
      this.fire(this.bullets, this.shot, playerShotAngles, this.spaceShip.x, this.spaceShip.y - 40,
        -Math.PI / 2, playerBulletSpeed, this.chaosShots > 0);
      this.chaosShots = Math.max(0, this.chaosShots - 1);
      this.bulletTime = this.time.now + playerFireDelay[this.shot];
    }
  },
  checkWaveCleared: function () {
    if (!this.waveInProgress || !this.spaceShip.alive || this.enemies.countLiving() > 0) {
      return;
    }
    if (this.wave + 1 < this.waves.length) {
      this.wave++;
      this.announceWave();
    } else {
      this.waveInProgress = false;
      this.endGame('You win!\nPress R for level ' + (level + 1));
    }
  },
  // direction: -1 left, 0 forward, 1 right
  turnShip: function (direction) {
    var last = shipFrames.length - 1;
    var target = direction * last;
    var step = last * this.time.physicsElapsed / shipTurnTime;
    if (this.shipTurn < target) {
      this.shipTurn = Math.min(target, this.shipTurn + step);
    } else {
      this.shipTurn = Math.max(target, this.shipTurn - step);
    }
    this.spaceShip.frameName = shipFrames[Math.round(Math.abs(this.shipTurn))];
    this.spaceShip.scale.x = this.shipTurn > 0 ? -shipScale : shipScale;
  },
  // Only while moving
  dodge: function () {
    var moving = this.cursors.left.isDown || this.cursors.right.isDown ||
      this.cursors.up.isDown || this.cursors.down.isDown;
    if (moving && this.spaceShip.alive && this.timeToDodge <= 0) {
      this.dodgeTime = dodgeDuration;
      this.timeToDodge = dodgeDuration + dodgeWait;
    }
  },
  updateDodge: function () {
    var depth, size;
    this.dodgeTime = Math.max(0, this.dodgeTime - this.time.physicsElapsedMS);
    this.timeToDodge = Math.max(0, this.timeToDodge - this.time.physicsElapsedMS);
    // Goes down quickly, stays there and comes back quickly
    depth = Math.min(1, 2 * Math.sin(Math.PI * this.dodgeTime / dodgeDuration));
    size = 1 - dodgeDepth * depth;
    this.spaceShip.scale.x *= size; // turnShip() has just set it
    this.spaceShip.scale.y = shipScale * size;
    this.spaceShip.alpha = 1 - 0.5 * depth;
    this.shield.scale.setTo(0.5 * size, 0.5 * size);
  },
  update: function () {
    var direction = 0;
    this.land.tilePosition.y +=2;
    this.spaceShip.body.velocity.set(0);

    if (this.cursors.left.isDown) {
      direction = -1;
    } else if (this.cursors.right.isDown) {
      direction = 1;
    }
    this.spaceShip.body.velocity.x = direction * this.speed;
    this.turnShip(direction);
    this.updateDodge();
    if (this.fireButton.isDown) {
      this.shootBullet();
    }
    if (this.cursors.up.isDown) {
      this.spaceShip.body.velocity.y = -this.speed;
    } else if (this.cursors.down.isDown){
      this.spaceShip.body.velocity.y = this.speed;
    }
    this.enemies.forEachAlive(this.moveEnemy, this);
    this.bullets.forEachAlive(this.moveBullet, this);
    this.enemyBullets.forEachAlive(this.moveBullet, this);
    this.physics.arcade.overlap(this.bullets, this.enemies, this.hitToEnemy, null, this);
    if (this.dodgeTime <= 0) {
      this.physics.arcade.overlap(this.spaceShip, this.enemies, this.enemyAndPlayerCollision, null, this);
      this.physics.arcade.overlap(this.spaceShip, this.enemyBullets, this.bulletAndPlayerCollision, this.bulletTouchesShip, this);
    }
    this.physics.arcade.overlap(this.spaceShip, this.packages, this.takePackage, null, this);
    // The body is already where the ship is going to be drawn
    this.shield.x = this.spaceShip.body.position.x + this.spaceShip.body.width / 2;
    this.shield.y = this.spaceShip.body.position.y + this.spaceShip.body.height / 2;
    this.checkWaveCleared();
  },
  enemyAndPlayerCollision: function (player, enemy) {
    enemy.kill();
    this.destroyPlayer();
  },
  bulletAndPlayerCollision: function (player, bullet) {
    bullet.kill();
    if (this.shielded) {
      this.stoppedShot = bullet.shotNumber;
      this.loseShield();
    } else if (bullet.shotNumber !== this.stoppedShot) {
      // The other bullets of the shot that the shield stopped are part of the same hit
      this.destroyPlayer();
    }
  },
  // The image has empty corners next to the nose of the ship, bullets there do not hit.
  // Once the player won, the shots still flying do not hit either.
  bulletTouchesShip: function (player, bullet) {
    return !this.gameOver && (Math.abs(bullet.x - player.x) < 12 || bullet.y > player.y - 7);
  },
  destroyPlayer: function () {
    if (!this.spaceShip.alive) {
      return;
    }
    this.spaceShip.kill();
    this.explode(this.spaceShip.x, this.spaceShip.y);
    this.lives--;
    this.shot = 'single';
    this.shielded = false;
    this.chaosShots = 0;
    this.shield.visible = false;
    this.showLives();
    // A shot from the previous wave can destroy the player before this one starts
    this.time.events.remove(this.waveTimer);
    this.waveText.visible = false;
    if (this.lives > 0) {
      this.time.events.add(timeToRetry, this.retryWave, this);
    } else {
      youloose = true;
      this.endGame('Game over\nPress R to start again');
    }
  },
  init: function () {
    youloose = false;
    this.gameOver = false;
    this.shipTurn = 0;
    this.dodgeTime = 0; // left of the current one
    this.timeToDodge = 0; // until it can be done again
    this.shotNumber = 0;
    this.stoppedShot = null;
    this.waves = getWavesForLevel(level);
    this.hardness = firstLevelHardness + hardnessPerLevel * (level - 1);
    this.wave = 0;
    this.waveInProgress = false;
    this.speed = getShipSpeed(this.world.width);
    this.lazerSpeed = 100;
    this.showDebug = false;
  }
};

var gameSize = getGameSize();
var game = new Phaser.Game(gameSize.width, gameSize.height, Phaser.AUTO, 'game');

window.addEventListener('resize', function () {
  var size = getGameSize();
  if (!game.isBooted) {
    return;
  }
  game.scale.setGameSize(size.width, size.height);
  if (game.state.current === 'SpaceWar.Game' && game.state.created) {
    game.state.getCurrentState().fitToWorld();
  }
});

game.state.add('SpaceWar.Preloader', SpaceWar.Preloader);
game.state.add('SpaceWar.Game', SpaceWar.Game);

game.state.start('SpaceWar.Preloader');
