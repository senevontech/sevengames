/* How-to-play guides for the games we make (shown at /guide/:id, and written into plain HTML at
   build time by scripts/prerender.mjs so search engines can read them).
   Plain data, no imports: the build script loads this file directly. Keep every guide accurate
   to how the game really plays; update it when a game's rules or controls change.

   Not here on purpose: games embedded from other studios (not our content to describe) and the
   catalogue entries that reuse another game's engine under a second name. */

export type Guide = {
  /** one or two sentences: what the game is and why it's fun */
  intro: string;
  /** the goal, in a sentence */
  goal: string;
  how: string[];
  controls: string[];
  tips: string[];
  faq: { q: string; a: string }[];
};

export const GUIDES: Record<string, Guide> = {
  noughts: {
    intro: "Noughts is the classic three-by-three duel, played against Senevi, our computer opponent. A game takes under a minute, but beating a careful opponent takes real thought.",
    goal: "Get three of your marks in a row (across, down or diagonally) before your opponent does.",
    how: [
      "The board is a 3 × 3 grid. You and Senevi take turns placing one mark in an empty square.",
      "The first player to line up three marks in a row, column or diagonal wins.",
      "If all nine squares fill up with no line of three, the game is a draw.",
    ],
    controls: ["Tap or click an empty square to place your mark."],
    tips: [
      "Take the centre when you can: it is part of four possible lines, more than any other square.",
      "Corners are the next best squares (three lines each); edges are the weakest (two lines).",
      "Always check whether your opponent has two in a line before you play, and block it.",
      "The strongest attack is a fork: one move that creates two threats at once, so only one can be blocked.",
      "Against perfect play neither side can force a win, so a draw against a strong opponent is a good result.",
    ],
    faq: [
      { q: "Can I always win at Noughts?", a: "No. With perfect play from both sides every game is a draw. You win when your opponent makes a mistake, usually by missing a block or allowing a fork." },
      { q: "What's the best first move?", a: "The centre or a corner. Both keep the most lines open; the centre is the safest choice for beginners." },
    ],
  },
  "orbit-match": {
    intro: "Orbit Match is a memory game: every tile hides a picture, and every picture appears exactly twice. It trains short-term memory and rewards a calm, systematic approach.",
    goal: "Find every matching pair and clear the board in as few moves as possible.",
    how: [
      "All tiles start face down. Turn over two tiles per move.",
      "If the two pictures match, the pair stays face up. If not, both turn back over.",
      "The game ends when every pair has been found. Fewer moves means a better score.",
    ],
    controls: ["Tap or click a tile to turn it over."],
    tips: [
      "Work through the board in a fixed order (row by row) on your first pass so you know where you have already looked.",
      "When you turn a tile whose partner you've already seen, go straight to the partner: that's a free match.",
      "Say the picture and its position to yourself (\"star, top left\"); naming things makes them much easier to remember.",
      "Don't rush the second tile of a move. A wasted guess costs a whole move.",
    ],
    faq: [
      { q: "What's a good score?", a: "The fewer moves, the better. Anything close to the number of pairs on the board means you used your memory very well; most players take about one and a half to two times that." },
    ],
  },
  pulse: {
    intro: "Pulse is a reaction game. Targets light up for a split second; hit them before they disappear. It takes a minute to play and is surprisingly hard to put down.",
    goal: "Hit as many targets as you can before the round ends.",
    how: [
      "Targets appear one at a time in random places on the board and vanish after a short moment.",
      "Every target you hit adds to your score; targets that vanish are misses.",
      "As the round goes on, targets appear and disappear faster.",
    ],
    controls: ["Tap or click a target to hit it."],
    tips: [
      "Keep your eyes on the centre of the board, not on the last target: you'll spot new ones sooner from there.",
      "On a computer, keep the mouse near the middle between hits so every target is a short move away.",
      "Hit cleanly rather than frantically. Taps on empty space don't help.",
    ],
    faq: [{ q: "Does my device matter?", a: "A little: a responsive touch screen or mouse helps. Close other heavy apps or tabs for the smoothest play." }],
  },
  echo: {
    intro: "Echo is a memory and rhythm game. Pads light up in a sequence, and you play it back. Every round adds one more step.",
    goal: "Repeat the growing sequence correctly for as many rounds as you can.",
    how: [
      "Watch the pads light up, each with its own colour and tone.",
      "Repeat the same sequence by pressing the pads in the same order.",
      "If you get it right, the sequence repeats with one new step added at the end. One mistake ends the game.",
    ],
    controls: ["Tap or click the pads in the order they lit up."],
    tips: [
      "Use the sounds as well as the colours: many players remember a tune more easily than a list of positions.",
      "Group the sequence into chunks of three or four steps, like a phone number.",
      "The start of the sequence never changes, so you only need to learn the newest step each round.",
      "Don't start pressing until the sequence has finished playing.",
    ],
    faq: [{ q: "How long can the sequence get?", a: "There's no limit: it keeps growing as long as you keep repeating it correctly." }],
  },
  merge: {
    intro: "Merge is a sliding number puzzle. Every move slides all the tiles on the board, and equal tiles join into one twice as big. Reaching the 2048 tile takes planning, not luck.",
    goal: "Merge tiles to build the highest tile you can, ideally 2048 or beyond.",
    how: [
      "Each move slides every tile as far as it can go in one direction: up, down, left or right.",
      "When two tiles with the same number touch, they merge into one tile with their sum (2 + 2 = 4, 4 + 4 = 8 …).",
      "After every move a new small tile (a 2 or a 4) appears in an empty spot.",
      "The game ends when the board is full and no move can merge anything.",
    ],
    controls: ["Arrow keys on a keyboard.", "Swipe up, down, left or right on a touch screen."],
    tips: [
      "Pick a corner and keep your biggest tile in it for the whole game.",
      "Mostly use only two or three directions (for example left, down and right) so the big tile never leaves its corner.",
      "Build a chain along one edge with numbers that shrink away from the corner (1024, 512, 256 …), so merges cascade.",
      "Avoid the move that would pull your biggest tile out of its corner unless there is truly no other move.",
      "Think one move ahead about where the new tile could appear.",
    ],
    faq: [
      { q: "Is reaching 2048 the end?", a: "No. You can keep playing after 2048 and try for 4096 and higher." },
      { q: "Why did a 4 appear instead of a 2?", a: "New tiles are usually 2s, but sometimes a 4 appears. That's normal." },
    ],
  },
  minefield: {
    intro: "Minefield is a logic puzzle. Some cells hide mines; every safe cell tells you how many mines touch it. With careful reasoning you can clear the whole field.",
    goal: "Reveal every safe cell without uncovering a mine.",
    how: [
      "Reveal a cell. If it's a mine, the game is over.",
      "A safe cell shows a number: how many of its eight neighbours are mines. A blank cell has no mines around it, and its neighbours open automatically.",
      "Use the numbers to work out where the mines must be, and mark them with flags.",
      "You win when every safe cell is revealed. Your time is your score: faster is better.",
    ],
    controls: ["Tap or click a cell to reveal it.", "Right-click (or use the flag option on a touch screen) to place a flag on a suspected mine."],
    tips: [
      "A cell showing 1 with only one hidden neighbour: that neighbour is a mine. Flag it.",
      "If a number already has as many flags around it as its value, every other neighbour is safe.",
      "Look for patterns along edges, such as 1-2-1 and 1-2-2-1, which always place mines the same way.",
      "Only guess when there's truly no safe move, and then prefer cells far from the numbers.",
    ],
    faq: [
      { q: "Is the first click always safe?", a: "Start in the middle of the board: it usually opens a large area and gives you lots of numbers to work with." },
      { q: "Why is a lower score better here?", a: "Minefield is scored by time, so the fastest clear is the best." },
    ],
  },
  gallows: {
    intro: "Gallows is the classic word-guessing game. A hidden word, one letter at a time, and only six misses allowed.",
    goal: "Guess the hidden word before you make six wrong guesses.",
    how: [
      "The word is shown as blanks, one per letter.",
      "Pick a letter. If it's in the word, every place it appears is filled in. If not, that counts as a miss.",
      "Guess the whole word before your sixth miss to win.",
    ],
    controls: ["Tap or click letters on the on-screen keyboard, or type them on a physical keyboard."],
    tips: [
      "Start with the most common vowels: E, A, O, I.",
      "Then try the most common consonants: T, N, S, R, L.",
      "Look at the shape of the word: a two-letter ending is often -ED, -ER or -LY; a word ending in a single blank after a vowel is often S or E.",
      "Avoid rare letters (Q, X, Z, J) until the word suggests them.",
    ],
    faq: [{ q: "Are the words random?", a: "Yes, a new word is picked each game from a large list of everyday English words." }],
  },
  brainline: {
    intro: "Brainline is a quick quiz of logic puzzles and general knowledge, with instant feedback after every answer.",
    goal: "Answer as many questions correctly as you can across three rounds.",
    how: [
      "Each question shows a few possible answers. Pick the one you think is right.",
      "You see straight away whether you were right, and the correct answer if you weren't.",
      "The quiz has three rounds; your score is the number of correct answers.",
    ],
    controls: ["Tap or click an answer."],
    tips: [
      "Read the whole question: logic questions often hinge on one word like \"not\" or \"always\".",
      "Rule out answers you know are wrong first; picking between two is much easier than between four.",
      "For number puzzles, look at the differences between numbers, not just the numbers.",
    ],
    faq: [{ q: "Do the questions repeat?", a: "Questions are drawn from a pool, so you may see some again, but the order and mix change every game." }],
  },
  "number-rush": {
    intro: "Number Rush is fast mental arithmetic against the clock. It's a great warm-up for your brain and gets harder the longer your streak runs.",
    goal: "Answer as many sums as you can, as fast as you can, without breaking your streak.",
    how: [
      "A sum appears: addition, subtraction or multiplication.",
      "Enter the answer before the timer runs out.",
      "Correct answers raise your score and streak; a wrong answer or running out of time ends the run.",
    ],
    controls: ["Type the answer with the on-screen keypad or your keyboard, then confirm."],
    tips: [
      "For addition, round one number and correct afterwards: 48 + 37 = 50 + 37 − 2 = 85.",
      "For subtraction, count up from the smaller number: 63 − 28 → 28 to 30 is 2, 30 to 63 is 33, so 35.",
      "Know your times tables to 12 by heart; they come up constantly.",
      "Keep a steady rhythm. Hesitating costs more time than a quick double-check.",
    ],
    faq: [{ q: "Does it get harder?", a: "Yes. The longer your streak, the bigger the numbers and the less time you get." }],
  },
  typewave: {
    intro: "Typewave is a typing speed game: words appear and you type them exactly before the timer drains.",
    goal: "Type as many words correctly as you can before time runs out.",
    how: [
      "A word appears on screen.",
      "Type it exactly as shown and confirm. Correct words add to your score and top up the timer.",
      "Mistyped words don't count. The game ends when the timer empties.",
    ],
    controls: ["Type on your keyboard (or the on-screen keyboard on a phone) and press Enter."],
    tips: [
      "Accuracy first: a mistake costs more time than typing slightly slower.",
      "Read the next word as soon as it appears, before you start typing it.",
      "Keep your fingers on the home row (ASDF JKL;) if you use a physical keyboard.",
    ],
    faq: [{ q: "Does it work on a phone?", a: "Yes, with the phone's keyboard, though a physical keyboard is faster." }],
  },
  skyline: {
    intro: "Skyline is a quick game of odds and nerve: will the next number be higher or lower than this one?",
    goal: "Build the longest streak of correct higher-or-lower guesses.",
    how: [
      "A number is shown.",
      "Guess whether the next number will be higher or lower.",
      "Each correct guess extends your streak. One wrong guess ends it.",
    ],
    controls: ["Tap or click Higher or Lower."],
    tips: [
      "Use the range: if the number is near the top, \"lower\" is much more likely, and the other way round.",
      "Numbers in the middle are true coin flips; that's where streaks usually end.",
      "Don't let a long streak change your logic: each guess is independent.",
    ],
    faq: [{ q: "Is it just luck?", a: "Partly, but playing the odds (guessing towards the middle of the range) makes long streaks far more likely." }],
  },
  "mole patrol": {
    intro: "Mole Patrol is a fast tapping game: moles pop out of their holes for a moment, and you bop them before they hide.",
    goal: "Hit as many moles as you can before time runs out.",
    how: [
      "Moles appear in random holes and duck back down after a short time.",
      "Hit a mole while it's up to score a point.",
      "The round lasts about a minute and speeds up as it goes.",
    ],
    controls: ["Tap or click a mole to hit it."],
    tips: [
      "Look at the whole board rather than following one hole.",
      "On a phone, use two thumbs, one for each half of the board.",
      "Don't chase a mole that is already going down; look for the next one.",
    ],
    faq: [{ q: "Do I lose points for missing?", a: "Missed moles simply don't score, so keep going." }],
  },
  "hue duo": {
    intro: "Hue Duo tests your colour vision: one tile is a slightly different shade from the rest. Find it before time runs out.",
    goal: "Spot the odd shade out, level after level, as the difference gets smaller.",
    how: [
      "A grid of tiles appears, all the same colour except one.",
      "Tap the tile that's different. Each correct tap moves you up a level.",
      "As you level up the grid gets bigger and the difference gets smaller.",
    ],
    controls: ["Tap or click the odd tile."],
    tips: [
      "Don't stare at single tiles: look at the whole grid, slightly unfocused, and the odd one tends to stand out.",
      "Turn your screen brightness up and avoid glare or night-light filters.",
      "Scan in a pattern (rows or columns) when the difference gets very small.",
    ],
    faq: [{ q: "Is it fair for colour-blind players?", a: "The differences are in brightness and saturation as well as hue, but some levels will be harder with colour-vision differences." }],
  },
  slide: {
    intro: "Slide is the classic 15-puzzle: fifteen numbered tiles in a 4 × 4 frame with one empty space. Slide them back into order.",
    goal: "Put the tiles in order from 1 to 15 with the empty space in the bottom-right corner, in as few moves and as little time as possible.",
    how: [
      "The tiles start shuffled. Only tiles next to the empty space can move.",
      "Moving a tile slides it into the empty space.",
      "The puzzle is solved when the tiles read 1 to 15, row by row.",
    ],
    controls: ["Tap or click a tile next to the empty space to slide it."],
    tips: [
      "Solve the top row first (1 to 4), then the second row (5 to 8). Don't disturb them afterwards.",
      "For the last tile of a row (4 or 8), park it below its target first, then slide the row's third tile aside and swing both in together.",
      "With two rows left, solve the left column pair by pair (9 and 13, then 10 and 14), then finish the last small square.",
      "Every shuffle in this game is solvable.",
    ],
    faq: [{ q: "Why is a lower score better?", a: "Slide is scored by how quickly you solve it, so less is better." }],
  },
  serpent: {
    intro: "Serpent is the classic snake game. Eat, grow longer, and don't run into yourself.",
    goal: "Grow your snake as long as possible.",
    how: [
      "Your snake moves constantly in the direction it faces.",
      "Steer it to the food. Each bite makes it longer and adds to your score.",
      "Hitting your own body ends the game.",
    ],
    controls: ["Arrow keys on a keyboard.", "Swipe in the direction you want to turn on a touch screen."],
    tips: [
      "Move in long, tidy loops along the edges instead of zig-zagging.",
      "Leave yourself an escape route: never steer into a space smaller than your tail can leave.",
      "When the snake is long, follow your own tail: the space it leaves behind is always safe.",
    ],
    faq: [{ q: "Can I reverse direction?", a: "No. The snake can't turn straight back on itself; turn twice to go the other way." }],
  },
  carrom: {
    intro: "Carrom is the much-loved tabletop game from South Asia, recreated with real physics: flick the striker, knock coins into the corner pockets, and claim the queen.",
    goal: "Pocket all nine of your coins and cover the queen before your opponent does.",
    how: [
      "Each player has nine coins of one colour; the red coin in the middle is the queen.",
      "Place the striker on your baseline, aim, and flick it to hit the coins.",
      "Pocketing your own coin gives you another turn. Pocketing the striker is a foul and costs a coin.",
      "The queen must be \"covered\": after pocketing her, you must pocket one of your own coins on your next shot, or she goes back to the centre.",
      "The first player to pocket all their coins (with the queen covered) wins.",
    ],
    controls: [
      "Drag the striker along your baseline to position it.",
      "Drag back from the striker to aim and set power, then release to shoot.",
      "Arrow keys / A and D can fine-tune position and aim; Space or Enter shoots.",
    ],
    tips: [
      "Go for easy coins near the pockets first; clearing them opens the board.",
      "Use gentle shots for coins near pockets. Too much power often bounces them out.",
      "Bank shots off the cushions are reliable once you learn the angles.",
      "Try to pocket the queen when you have a coin ready to cover her straight after.",
    ],
    faq: [
      { q: "Who can I play against?", a: "Senevi (our computer opponent), a friend on the same device, or other players online." },
      { q: "What happens if I pocket the striker?", a: "That's a foul: you lose your turn and one of your pocketed coins goes back on the board." },
    ],
  },
  stack: {
    intro: "Stack is a one-button timing game: blocks slide back and forth, and you drop each one onto the tower below.",
    goal: "Build the tallest tower you can.",
    how: [
      "A block slides across the top of the tower.",
      "Drop it. Any part that hangs over the edge of the block below is sliced off.",
      "Each new block is only as big as what's left, so mistakes make the game harder. The game ends when you miss completely.",
    ],
    controls: ["Tap or click anywhere, or press Space, to drop the block."],
    tips: [
      "Watch the edge of the block below, not the moving block, and drop when they line up.",
      "Find a rhythm: the speed is regular, so counting the beat helps.",
      "Perfect drops keep your block full-size. Small errors add up quickly.",
    ],
    faq: [{ q: "Does it speed up?", a: "Yes, the blocks move a little faster as your tower grows." }],
  },
  dodge: {
    intro: "Dodge is an arcade space game: weave through meteors, comets and creatures, blast what you can, and grab power-ups.",
    goal: "Survive as long as you can and rack up the highest score.",
    how: [
      "Your ship moves left and right along the bottom of the screen and fires upward.",
      "Meteors, comets and space creatures fall towards you. Shoot them or dodge them.",
      "Power-ups upgrade your blaster. One hit ends the run.",
    ],
    controls: ["Arrow keys or A / D to move.", "On a touch screen, drag to move the ship."],
    tips: [
      "Stay near the middle: it's easier to escape in either direction.",
      "Collect power-ups early; a stronger blaster clears the screen and keeps you safe.",
      "Watch the top of the screen, not your ship, to see danger coming.",
    ],
    faq: [{ q: "Is there an end?", a: "No. It keeps getting harder until you're hit, so every run is a chase for a new best score." }],
  },
  "connect-four": {
    intro: "Connect Four is the classic vertical strategy game against Senevi. Drop discs, plan ahead, and line up four.",
    goal: "Get four of your discs in a row (across, down or diagonally) before Senevi does.",
    how: [
      "The board has seven columns. On your turn, drop a disc into any column that isn't full; it falls to the lowest empty spot.",
      "Players alternate turns.",
      "The first to connect four in a row wins. Faster wins score higher.",
    ],
    controls: ["Tap or click a column to drop a disc."],
    tips: [
      "Play the middle column early: it's part of the most possible lines.",
      "Before every move, check whether your opponent can win next turn, and block it.",
      "Look for moves that create two threats at once; your opponent can only block one.",
      "Be careful about the spot directly above an opponent's threat: filling the space below it can hand them the win.",
    ],
    faq: [{ q: "Who goes first?", a: "You do. Going first is an advantage, so use the middle column." }],
  },
  "lights-out": {
    intro: "Lights Out is a logic puzzle: each switch flips a light and its neighbours. Turning them all off is harder than it looks.",
    goal: "Switch every light off in as few moves as possible.",
    how: [
      "Tapping a light toggles it and the lights directly above, below, left and right of it.",
      "Lights that were on turn off, and lights that were off turn on.",
      "The puzzle is solved when every light is off.",
    ],
    controls: ["Tap or click a light."],
    tips: [
      "\"Chase the lights\": go row by row from the top. For every light that's on, tap the light directly below it. This clears each row in turn.",
      "When only the bottom row is left lit, the pattern tells you which lights in the top row to press before chasing again.",
      "Pressing the same light twice undoes it, so each light only ever needs pressing once.",
      "The order of presses doesn't matter, only which lights you press.",
    ],
    faq: [{ q: "Is every puzzle solvable?", a: "Yes, every board in this game is generated so that it can be solved." }],
  },
  arrows: {
    intro: "Arrows is a puzzle of order and clear paths: tap an arrow and it flies off the board, but only if nothing blocks its way.",
    goal: "Clear every arrow from the board without losing all three lives.",
    how: [
      "Each arrow points in one direction.",
      "Tap an arrow to send it flying in that direction. If the path to the edge is clear, it leaves the board.",
      "If another arrow is in the way, it bumps and you lose a life.",
      "Clear the board to finish the level; levels get bigger and more tangled as you go.",
    ],
    controls: ["Tap or click an arrow."],
    tips: [
      "Start with arrows near the edges that point outward. Their way is always clear.",
      "Before tapping, follow the arrow's line to the edge with your eye.",
      "Look for arrows that block several others; clearing them first opens up the board.",
    ],
    faq: [{ q: "What happens when I lose all lives?", a: "The level restarts, and you can try a different order." }],
  },
  chess: {
    intro: "Chess, the game of kings: play Senevi at three strengths, a friend on the same device, or rated games online with a clock.",
    goal: "Checkmate your opponent's king: attack it so that it has no way to escape.",
    how: [
      "Each side starts with 16 pieces: a king, a queen, two rooks, two bishops, two knights and eight pawns. White moves first.",
      "Each piece moves in its own way. Capturing means moving onto a square held by an enemy piece.",
      "If your king is attacked (in check), you must get it out of check on your next move.",
      "Checkmate wins. A position with no legal move but no check (stalemate) is a draw.",
      "Special moves are included: castling, en passant and pawn promotion.",
    ],
    controls: ["Tap or click a piece, then tap or click the square to move it to. You can also drag pieces."],
    tips: [
      "Control the centre (the four middle squares) with pawns and pieces early.",
      "Develop your knights and bishops before moving the same piece twice.",
      "Castle early to keep your king safe.",
      "Before every move, ask: what is my opponent threatening?",
      "Don't trade pieces without a reason; count what you win and lose in each exchange.",
    ],
    faq: [
      { q: "How strong is Senevi?", a: "You choose: three levels, from friendly to a solid club-level challenge." },
      { q: "Are online games timed?", a: "Yes, online games use a chess clock so games keep moving." },
    ],
  },
  ludo: {
    intro: "Ludo is the family race game: roll the dice, bring your four tokens home, and send rivals back to base.",
    goal: "Get all four of your tokens around the board and into your home column first.",
    how: [
      "Each player has four tokens in their base. Roll a six to bring a token onto the board.",
      "Move a token forward by the number rolled. A six gives you another roll.",
      "Landing on an opponent's token sends it back to their base. Safe squares (marked) protect tokens.",
      "Tokens finish by moving up their home column into the centre; the exact roll may be needed.",
    ],
    controls: ["Tap or click the dice to roll, then tap the token you want to move."],
    tips: [
      "Get more than one token out early so you always have a useful move.",
      "Capture when you can, especially tokens close to their home.",
      "Keep tokens on safe squares when rivals are just behind them.",
      "Don't rush one token home while the others are still in base.",
    ],
    faq: [{ q: "How many players?", a: "Two to four: Senevi fills any empty seats, or play friends on one device or online." }],
  },
  spacefall: {
    intro: "Spacefall is an endless space shooter. Fly anywhere on the screen, blast fighters, rocks, aliens and mines, and evolve your ship as you go.",
    goal: "Survive as long as possible, score as high as possible, and beat the boss every fifth level.",
    how: [
      "Enemies and hazards come from the top of the screen. Your ship fires automatically.",
      "Destroying enemies fills your progress; your ship upgrades automatically from Scout towards Ultimate Destroyer.",
      "Every fifth level brings a boss with its own attack patterns.",
      "Taking too much damage ends the run.",
    ],
    controls: ["Arrow keys or W A S D to fly.", "On a touch screen, drag to move the ship.", "P or Escape pauses."],
    tips: [
      "Keep moving: standing still makes you an easy target.",
      "Stay low on the screen to have the most time to react.",
      "Learn each boss's pattern; they all have gaps you can sit in.",
      "Mines are slow but dangerous; shoot them before they drift into your path.",
    ],
    faq: [{ q: "Do I need to press a button to shoot?", a: "No, firing is automatic: focus on flying." }],
  },
  "snake-ladder": {
    intro: "Snake & Ladder is the classic board game of ups and downs. Roll, climb the ladders, slide down the snakes, and be first to square 100.",
    goal: "Be the first to land exactly on square 100.",
    how: [
      "Players take turns rolling one die and moving their token forward that many squares.",
      "Land at the bottom of a ladder and you climb to its top. Land on a snake's head and you slide down to its tail.",
      "You must land exactly on 100. If your roll would take you past it, you don't move.",
    ],
    controls: ["Tap or click the dice to roll."],
    tips: [
      "It's a game of luck, so the fun is in the swings: no roll is ever wasted thinking.",
      "Near the end, remember you need an exact roll to finish.",
    ],
    faq: [{ q: "How many can play?", a: "Two to four: Senevi, friends on one device, or online." }],
  },
  ridgeway: {
    intro: "Ridgeway is a hill-driving game about balance. Keep a sprung, heavy vehicle on its wheels over ever steeper ground, with gas, brake, a tilt control for balance and a tank that is always running down.",
    goal: "Reach the flag in each of the 30 levels, or drive as far as you can on the endless road.",
    how: [
      "Hold the gas to drive and the brake to slow down; the brake also reverses when you have stopped.",
      "↑ lifts the nose and ↓ drops it, on the ground and in the air. On the ground a tap leans the car and holding lifts a wheel; hold too long and it tips over. In the air, use them to land on both wheels.",
      "Hitting the ground hard with the nose, tail or roof wrecks the car and ends the drive. So does getting stuck on your roof, or stopping without fuel.",
      "Red cans fill the tank. Coins are yours to keep even when a drive ends badly.",
      "A level gives one star for finishing, a second for beating the star time, and a third for also taking 75% of the coins.",
      "The levels run through three worlds of ten: countryside, desert and snow. Sand and snow give less grip.",
      "Finishing the fifth level of a world opens the next world's endless road.",
    ],
    controls: [
      "Keyboard: → or D for gas, ← or A for brake, ↑ or W for nose up, ↓ or S for nose down, P or Esc to pause.",
      "Phone: four arrow buttons, nose up and nose down on the left, brake and gas on the right. Turning the phone sideways shows more of the road.",
    ],
    tips: [
      "When the nose starts to lift on a climb, tap ↓ or ease off the gas.",
      "Match the slope you are about to land on: nose down on a downhill, nose up on an uphill.",
      "Take some speed into a climb instead of starting it from a standstill.",
      "Buy tyres before the desert and snow levels; grip matters more than power there.",
      "A full flip landed on your wheels pays 50 coins, but only try it off a big crest.",
    ],
    faq: [
      { q: "How do I get more vehicles?", a: "You start with the Trail Jeep. The Dune Buggy, Camper, Monster Truck and Rally Car are in the Ridgeway shop for Chips, and each drives differently." },
      { q: "Where is my progress kept?", a: "Stars, coins and upgrades are kept on the device you play on. Vehicles you buy belong to your account." },
    ],
  },
  "flick-cricket": {
    intro: "Flick Cricket is a 3D cricket game you play with one finger. You bat and you bowl, both with a flick, in a full stadium against Senevi. Play through a World Cup with 20 countries, a league between ten Indian cities, or a single match of 1, 2, 5 or 10 overs.",
    goal: "Score more runs than the other side. When you bat second, pass their total before your balls or wickets run out.",
    how: [
      "Choose the World Cup, the City Super League or a quick match, then pick your side, the number of overs and the level. Stronger sides time the ball better and bowl faster.",
      "When you bat, a mark on the pitch shows where the ball will land and an orange ring closes as it arrives. Flick when the two rings meet. Flick up to play it straight, to the left or right to send it square.",
      "The speed and length of the flick set how hard you hit. Gentle flicks stay on the ground. Hard ones go in the air, which is how you hit sixes and also how you get caught.",
      "When you bowl, choose pace or spin and one of four balls, such as an outswinger or a leg break. Drag the green mark to where it should land and press Bowl. As the bowler runs in, tap when the needle meets the green. A good release lands on the mark; a poor one strays.",
      "The map in the corner shows every fielder and the ball. When you bowl, tap it to pick a field or drag the fielders where you want them, with no more than five outside the circle.",
      "The batters take safe runs on their own. The Run button calls for one more. It turns from green to red as the throw gets closer, and a bad call means a run-out.",
      "In the World Cup you play four group matches, and the top two of each group reach the quarter-finals. In the league you play the other nine cities once, and the top four go to the play-offs. A tied knockout match goes to a super over.",
    ],
    controls: [
      "Phone: flick anywhere on the screen to bat. To bowl, drag the mark, press Bowl, then tap to let the ball go.",
      "Mouse: press, move quickly and let go.",
      "Keyboard: hold an arrow key for the direction and press Space to hit. Add Shift to hit it in the air. When bowling, the arrow keys move the mark, Space starts the run-up and Space again lets the ball go. While the batters run, Space calls for one more.",
    ],
    tips: [
      "Play the first few balls gently until you have the pace of the pitch.",
      "Spinners bowl much slower than fast bowlers, so wait longer before you flick.",
      "Look at the map before each ball and flick between the fielders. Running two is safer than clearing a fielder.",
      "A ball that lands close to the batter is hard to lift. Wait for a shorter one to go for six.",
      "When you bowl, mix up length and pace. The same ball again and again gets easier to hit.",
    ],
    faq: [
      { q: "Is my tournament saved?", a: "Yes, on the device you play on, after every match. If you leave in the middle of a match, that match starts again from the toss." },
      { q: "Can I skip part of a match?", a: "Yes. Pause and choose to skip to the end of the innings. The rest is worked out from the strength of both sides." },
      { q: "Are these real teams and players?", a: "The countries are real cricketing nations, and the league uses city names only. Kits, badges and players are made up for this game, and it is not connected to any cricket board or league." },
      { q: "How is my score worked out?", a: "Your runs, plus points for each wicket you take and for winning, multiplied by the level: 1 for Easy, 1.5 for Normal and 2 for Hard. Your best goes to the leaderboard." },
    ],
  },
  blindshot: {
    intro: "Blindshot is a 3D duel for two. Each of you has five covers on your side of a yard. One player hides, the other guesses where and shoots straight through the cover, and then you swap. It is part aim, part reading the other person.",
    goal: "Bring the other player's health from 100 to nothing before they do the same to you.",
    how: [
      "When it is your turn to hide, you have 15 seconds. Tap a cover to run behind it, choose how you hide, and drag to shift a little left or right. Behind a tall cover you stand or kneel. Behind a low one you kneel or lie flat.",
      "When it is your turn to shoot, you hear a rustle and see dust between two covers that stand side by side. The other player is behind one of those two.",
      "Every cover can be shot through, so aim at the spot where you think the head or body is. Your hands are least steady just after moving the aim, so let it settle before you fire.",
      "A headshot ends the duel at once with any weapon. A hit to the body costs the most health after that, and arms and legs cost less.",
      "After the last shot the view moves round behind the cover and shows where they really were. Spears and arrows stay stuck in the covers, so you can see what has been tried.",
      "The spear gives you one throw a turn, but a body hit finishes the duel. The bow has two arrows, the pistol three rounds, and the rifle two rounds with a scope.",
    ],
    controls: [
      "Mouse: move to aim and click to fire. Right-click or Shift looks through the rifle's scope.",
      "Keyboard: arrow keys to aim or change cover, W and S for how you hide, A and D to shift, Space to fire or confirm.",
      "Phone: tap a cover and drag to shift when hiding. When shooting, drag to aim and tap the round button. The game fills the screen sideways.",
    ],
    tips: [
      "Don't go back to the same cover every turn. Senevi remembers, and so do people.",
      "Kneeling behind a tall cover makes a shot at head height miss completely.",
      "Lying flat gives the smallest target, but almost any hit from the front is close to the head.",
      "With the pistol, spend the first two rounds on different covers.",
      "Shift to one side of the cover. Most first shots go through the middle.",
    ],
    faq: [
      { q: "How do I play with a friend?", a: "Choose Online, open a room and send the four-letter code. You can also play on one device: pick Same device and pass it over each turn. Online duels need both players to be signed in." },
      { q: "Do I need to buy a weapon?", a: "No. The spear is free and can win any duel. The bow, pistol and rifle are in the Blindshot shop for Chips, and are yours to keep." },
      { q: "Can the other player see where I hide online?", a: "No. Your hiding place stays on your device until their shots are over. The game then checks it against what was promised at the start of the turn, so neither side can change their answer." },
      { q: "What does the score mean?", a: "A win against Senevi or online scores points for the health you have left, headshots and how few turns it took. Your best goes to the leaderboard." },
    ],
  },
  touchdown: {
    intro: "Touchdown is a 3D lander game. Fly a spacecraft down onto the Moon, Mars and Europa with one engine and a lean control, and set it down gently inside a small ring before the fuel runs out.",
    goal: "Land softly, upright and on target in each of the 30 missions, or make as many landings in a row as you can in the endless survey.",
    how: [
      "Hold Thrust to fire the engine. It pushes along the lander's body, takes a moment to build up and a moment to die away, and burns fuel all the time it runs.",
      "Leaning the lander points the engine to one side, which pushes you across the ground. To stop drifting, lean the other way, then stand it upright again before you touch down.",
      "The readouts show your height (ALT), how fast you are coming down (V/S), how fast you are moving across (H/S) and how far the landing zone is. The arrow at the edge of the screen points to the zone when it is out of view.",
      "A landing counts when the lander rests on its legs inside the ring. Come down faster than the legs can take, slide sideways, lean too far, land on a slope or hit a rock and the lander is wrecked.",
      "Each mission gives one star for landing in the ring, two for landing in the inner ring, and three for the inner ring with a quarter of the fuel you started with still in the tank.",
      "There are ten missions on each world. The Moon has no air and black shadows. Mars pulls almost twice as hard and its wind pushes you off line. On Europa, jets of vapour burst out of the ice and throw you upwards.",
      "The survey is endless: after each landing you take on some fuel and fly to the next site, further away and harder. One crash ends it, and your score goes to the leaderboard. A world's survey opens after its fifth mission.",
    ],
    controls: [
      "Keyboard: Space or Shift for thrust, W A S D or the arrow keys to lean, C to change the camera, P or Esc to pause.",
      "Phone: drag the stick on the left to lean and hold the Thrust button on the right. The game always fills the screen sideways.",
    ],
    tips: [
      "Burn early and steadily rather than late and hard. The engine needs a moment to build up.",
      "Kill your sideways speed high up, then come straight down over the ring.",
      "In the last few metres, aim for a sink rate of one or two metres a second.",
      "On Mars, lean a little into the wind to hold your line.",
      "On Europa, watch for the white columns of vapour and go round them.",
      "The camera button goes through four views: behind the lander, an onboard camera fixed to its side, one looking straight down, and the control centre in orbit. The orbital view is good for lining up on the ring, and the downward one for the final metres.",
    ],
    faq: [
      { q: "How do I get more landers?", a: "You start with the Pathfinder. The Kestrel, Atlas, Vireo and Halcyon are in the Touchdown shop for Chips. Each flies differently: some are nimble with little fuel, some heavy with strong legs, and the Vireo has side jets." },
      { q: "Where is my progress kept?", a: "Stars and best scores are kept on the device you play on. Landers you buy belong to your account." },
    ],
  },
  skyburn: {
    intro: "Skyburn is an endless rocket game about timing. Launch a rocket off its pad and fire its engine in short burns, each one timed to a closing ring, to climb through the clouds, into orbit and on past the Moon, Mars, Jupiter and Saturn. The better your rhythm, the further it goes.",
    goal: "Reach the greatest height you can before the fuel runs out and the rocket coasts to the top of its climb.",
    how: [
      "On the pad, a pressure gauge swings up and down. Tap Burn while it is in the green band: a launch in the band leaves the pad fastest.",
      "In flight, each tap fires the engine for a little over half a second. A ring closes around the rocket: tap just as it meets the circle for a perfect burn. A little early or late is a good burn, further off is a miss. Every burn uses the same fuel, so a perfect one gives the most height for it.",
      "Five perfect burns in a row light the overdrive, which adds thrust to every burn until the streak breaks.",
      "Rockets have two to four stages. When the stage burning runs dry, the next tap drops it and lights the one above, and the rocket is lighter from then on.",
      "Flying fast through thick air low down heats the hull. If it gets too hot, the engine shuts itself down for a moment and the streak is lost.",
      "Lean left and right to pick up fuel cells, which top up the stage you are burning, and coins. Birds, planes, weather balloons, meteors, satellites, space junk, asteroids and chunks of ice each cost one of the rocket's hearts; lose them all and the rocket is lost.",
      "The route runs past the Moon, Mars, Jupiter, Saturn, Uranus and Neptune, then on to unknown worlds without end. You don't land: the rocket swings around each one and comes away faster, with fresh fuel, a repaired heart and bonus coins. The hangar shows which you have reached.",
      "Each stretch has its own dangers: space junk before the Moon, an asteroid belt between Mars and Jupiter, ice around Saturn and beyond.",
      "When every tank is empty the rocket coasts upward and time speeds up until it reaches the top of its climb. That height, in kilometres, goes to the leaderboard.",
    ],
    controls: [
      "Keyboard: Space, W, ↑ or Enter to burn, ← → or A D to lean, P or Esc to pause. A mouse click on the picture also burns.",
      "Phone: the two lean buttons on the left and the round Burn button on the right. The game fills the screen upright.",
    ],
    tips: [
      "Find the rhythm before chasing streaks: tap as the ring meets the circle, not when you see the colour change.",
      "Down in the thick air, a missed or skipped beat can save you from overheating. Up high, burn on every beat.",
      "Each rocket has its own rhythm. Heavy rockets beat slowly; light ones beat fast with a tight window.",
      "Fuel cells refill the stage you are burning, so grab them before a stage runs dry rather than after.",
      "Spend coins on engines and tanks first, then the heat shield.",
      "The Moon is 1,000 km up in this game. If your tanks are nearly dry close to a world, keep climbing: the swing around it refuels you.",
    ],
    faq: [
      { q: "How do I get more rockets?", a: "You start with the Sparrow. The Comet, Titan, Lumen and Phoenix are in the Skyburn shop for Chips. Each flies differently: more stages, a faster or slower rhythm, more thrust, more heat shielding or more hits." },
      { q: "Where is my progress kept?", a: "Coins, upgrades, your best height and the worlds you have reached are kept on the device you play on. Rockets you buy belong to your account." },
      { q: "Is the height real?", a: "The physics is: gravity weakens with height, the air thins out and drag and heating depend on it. The distances are not. The planets are far closer together than the real ones (the real Moon is about 384,000 km away), gravity fades faster high up, and fuel cells and swing-by refuelling are game rules, so that a flight of a few minutes can reach them." },
    ],
  },
  swipeout: {
    intro: "Swipeout is a 3D obstacle race for up to eight runners. Run, jump and duck through spinning bars, swinging hammers, falling tiles, pushers and fake doors, and shove your rivals on the way.",
    goal: "Reach the finish line first.",
    how: [
      "You run forward automatically; you steer, jump and duck.",
      "Every race builds a new course from many obstacle sections, getting harder towards the end.",
      "Fall off the track and you go back to the last checkpoint gate you passed.",
      "The race ends when everyone has finished, or a short time after the first runner crosses the line.",
    ],
    controls: [
      "Keyboard: ← / → or A / D to steer, ↑, W or Space to jump, ↓ or S to duck.",
      "Phone: the on-screen arrows to steer and the jump and duck buttons, or drag to steer, swipe up to jump and swipe down to duck.",
    ],
    tips: [
      "Jump the low spinning bars and duck the high ones.",
      "Holding duck stops you walking off an edge: use it to wait for a moving platform.",
      "Real doors break open; fake ones bounce you back. Watch which doors others get through.",
      "Pushers punch out on a rhythm. Wait for one to pull back, then run past.",
      "Falling tiles drop a moment after you step on them, so keep moving across them.",
    ],
    faq: [{ q: "Can I play with friends?", a: "Yes: two players on one device (split screen), or up to eight online, with Senevi filling empty lanes." }],
  },
  blackjack: {
    intro: "Two card games on a felt table: Blackjack against the dealer, and Call Break against three Senevi players. Free table chips only, never real money.",
    goal: "Blackjack: finish closer to 21 than the dealer without going over. Call Break: win the number of tricks you call.",
    how: [
      "Blackjack: number cards count their value, picture cards count 10 and an ace counts 1 or 11.",
      "You and the dealer get two cards. Hit to take another card, Stand to keep your total. Going over 21 is a bust and loses.",
      "The dealer then draws until reaching 17 or more. Beat the dealer's total to win; a two-card 21 is a Blackjack.",
      "Call Break: four players, thirteen cards each. Before play, each player calls how many tricks they'll win. Spades are trumps.",
      "You must follow the suit led if you can. Make your call to score it; falling short costs points.",
    ],
    controls: ["Tap or click the action buttons (Hit, Stand, Double …) and the cards you want to play."],
    tips: [
      "Blackjack: stand on hard 17 or more; hit on 11 or less.",
      "Blackjack: when the dealer shows 2 to 6, they're more likely to bust, so stand on 12 or more.",
      "Call Break: count your high spades and aces before calling; it's safer to call slightly low.",
      "Call Break: keep track of which spades have been played.",
    ],
    faq: [{ q: "Is this gambling?", a: "No. Table chips are free, can't be bought and have no value outside the card table." }],
  },
  "last-card": {
    intro: "One Card is a fast colour-and-symbol matching card game. Get rid of all your cards first, and don't forget to call \"One card!\".",
    goal: "Be the first player to play all your cards.",
    how: [
      "Each player starts with a hand of cards. On your turn, play a card that matches the top card's colour or symbol.",
      "Action cards change the game: Skip makes the next player miss a turn, Reverse changes direction, +2 makes the next player draw two.",
      "If you can't play, draw a card.",
      "When you're down to one card, press \"One card!\" or you'll have to draw a penalty.",
    ],
    controls: ["Tap or click a card in your hand to play it, or the deck to draw."],
    tips: [
      "Save action cards for when the next player is close to finishing.",
      "Change the colour towards the colour you hold the most of.",
      "Watch what colours your opponents can't play; they'll draw when you switch to them.",
    ],
    faq: [{ q: "How can I play?", a: "Against Senevi, with friends on one device, or online." }],
  },
  pool: {
    intro: "Eight Ball is pool with real physics: aim, set power, add spin, and watch the balls rattle in the pockets.",
    goal: "Pot all the balls of your group (solids or stripes), then pot the black 8-ball.",
    how: [
      "Break the rack. The first ball potted after the break (in most cases) decides whether you're solids or stripes.",
      "Pot a ball of your group to keep your turn. Miss, and it's your opponent's turn.",
      "Fouls (potting the cue ball, hitting the wrong group first, or hitting nothing) give your opponent ball in hand.",
      "Once your group is cleared, pot the 8-ball to win. Potting the 8 too early loses the game.",
    ],
    controls: ["Drag to aim the cue, set power with the power control, and release (or press the shoot button) to strike. Add spin with the spin control."],
    tips: [
      "Think about where the cue ball will stop, not just the ball you're potting.",
      "Use follow (top spin) to roll forward after contact and draw (back spin) to come back.",
      "Softer shots are more accurate; only hit hard when you have to.",
      "If there's no good shot, play safe: leave the cue ball where your opponent has nothing easy.",
    ],
    faq: [
      { q: "Who can I play?", a: "Senevi, a friend on the same device, or online. There's also an endless solo mode against the clock." },
    ],
  },
  "chain-reaction": {
    intro: "Chain Reaction is a one-tap puzzle with real physics: pick the perfect spot, then watch glass orbs shatter, bead cups overflow and dominoes topple across the board.",
    goal: "Set off the biggest chain reaction you can with a single tap.",
    how: [
      "Each board is set up with pieces that can set each other off.",
      "Choose where to start the reaction with one tap.",
      "The reaction spreads from piece to piece. The more pieces it reaches, the higher your score.",
      "There's a new daily board (the same for everyone) and an endless mode.",
    ],
    controls: ["Tap or click where you want to start the reaction."],
    tips: [
      "Look for clusters: a start near many pieces spreads further.",
      "Pieces on the edges are often the hardest to reach, so plan a path to them.",
      "On the daily board, take your time before tapping; you can compare with other players afterwards.",
    ],
    faq: [{ q: "What's the daily board?", a: "A new board every day that's the same for everyone, so you can compare results." }],
  },
  "draw-a-tune": {
    intro: "Draw a Tune turns drawings into music. Every line you draw plays as notes: higher lines are higher notes and each colour is a different instrument.",
    goal: "Draw something that sounds good, or answer the daily prompt and share your song.",
    how: [
      "Draw on the canvas. A playhead sweeps from left to right and plays whatever it crosses.",
      "Height sets the pitch: the higher a line, the higher the note.",
      "Each colour is a different instrument. Pick a tempo, a musical scale and a drum beat.",
      "Each day there's a new prompt. Post your tune to the gallery, like others' songs, and remix them.",
    ],
    controls: ["Draw with your mouse, finger or stylus.", "Press Play (or Space) to hear it."],
    tips: [
      "Short dashes make separate notes; long lines make held or sliding notes.",
      "Choose a scale first: every note in the scale sounds good together.",
      "Use two or three colours for melody, chords and bass.",
      "Repeating a shape across the canvas makes a catchy rhythm.",
    ],
    faq: [{ q: "Do I need to know music?", a: "Not at all. The scale keeps everything in tune; just draw and listen." }],
  },
};
