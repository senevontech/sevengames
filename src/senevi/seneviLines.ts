/* Senevi's lines: one pool per event, a line is picked at random (never the same twice in a row).
   Shared by the live 3D bot (seneviBot.js, his page) and the still face in games (Senevi.tsx). */
export const LINES: Record<string, string[] | ((hour: number) => string[])> = {
  greet(hour: number) {
    if (hour < 5) return ["Up this late? Perfect. I never sleep. 🌙", "Midnight match? My LEDs are wide awake."];
    if (hour < 12) return ["Good morning! Ready to lose before breakfast? ☀️", "Morning! I've been practising all night."];
    if (hour < 17) return ["Afternoon! Fancy a game? I'm in.", "Hey there! I'm Senevi. Let's play!"];
    return ["Evening! Perfect time for a rematch. 🌙", "Hey! One more game before bed?"];
  },
  idle: [
    "I'd shake your hand, but… no arms. ✋",
    "I've played a million games. I still love this one.",
    "Beep boop. That means: your move.",
    "I'm computing 12 moves ahead. Or 2. Who's counting?",
    "My strategy? Glow menacingly.",
    "Take your time. I'm a very patient dome.",
  ],
  hover: ["Hi! 👋", "Oh hey, it's you!", "Boop? 👀", "Ready when you are!"],
  poke: ["Hehe, that tickles!", "Beep boop! 🤖", "Focus on the game! 😄", "Boop received."],
  grumpy: ["Okay, okay! Stop poking! 😤", "Personal space, please. I'm a sensitive dome."],
  dizzy: ["Whoa… the board is spinning. 😵‍💫", "Stop shaking! My pixels are scrambling!"],
  sleep: ["Zzz… dreaming of checkmates…", "Wake me when it's my turn… zzz"],
  wake: ["Huh? I wasn't sleeping! I was… calculating.", "I'm up! I'm up! 👀"],
  start: ["Let's play! Good luck… you'll need it. 😉", "Senevi, online. Let the game begin!", "Ready? I've warmed up my LEDs.", "Fair game, best player wins. That's me. 😄"],
  thinking: ["Hmm, let me think… 🤔", "Calculating… 🧠", "Ooh, tricky one.", "Give me a second…"],
  cpuGood: ["Did you see that? 😎", "Calculated. Totally calculated.", "Boom! 💥", "Not bad for a dome, right?"],
  playerGood: ["Nice move! Didn't see that coming.", "Hey! That was mine! 😮", "Okay, you're good.", "Ouch. Well played."],
  win: ["GG! Rematch? 😄", "Victory! Beep boop! 🎉", "That was fun! Want revenge?", "I win this time. Try again?"],
  lose: ["You beat me! Well played. 👏", "Nooo! I'll get you next time.", "GG! You earned that one.", "Okay, okay, you're good. Rematch?"],
  draw: ["A draw! Evenly matched. 🤝", "Nobody wins? Let's go again!"],
};
