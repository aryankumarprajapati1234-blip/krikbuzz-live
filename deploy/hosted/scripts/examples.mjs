// Small, synthetic examples. No production chat or account data is used in training.
export const questions = {
  top_scorer:
    'who is the top scorer|who has the most runs|highest individual score|which batter has scored the highest runs|who made the most runs|who leads the scoring|name the leading batter|highest run getter|who has scored the most|who tops the batting charts|best batter by runs|leading run scorer|who is leading with the bat|who scored most runs|highest scorer so far|sabse zyada run kisne banaye|sabse jyada runs kiske hain|top scorer kaun hai|किसने सबसे ज्यादा रन बनाए',
  score:
    'score|score please|what is the score|tell me the current score|team score|can i get a score update|how many runs on the board|how many runs have been scored|what is the total|current total|how many runs so far|score kya hai|kitne run hue|abhi kitne run bane|स्कोर क्या है',
  run_rate:
    'what is the run rate|scoring rate|what is the current scoring rate|how fast are they scoring|runs per over|average runs per over|run rate please|current run rate|crr|run rate kya hai|run rate kitna hai',
  wickets:
    'how many wickets have fallen|wickets down|how many are out|how many batters are out|wickets lost|how many batsmen got out|wicket count|how many wickets so far|kitne wicket gire|kitne out hue',
  overs:
    'how many overs|overs bowled|overs played so far|how many overs done|how far into the innings|overs complete|overs so far|overs kitne hue|kitne over ho gaye',
  sixes:
    'how many sixes|number of sixes|count the sixes|sixes hit|maximums so far|how many maximums|how many sixes have been hit|kitne chhakke lage|kitne six lage',
  fours:
    'how many fours|number of fours|count the fours|how many fours have been hit|fours so far|kitne chauke lage|how many boundaries worth four',
  extras:
    'how many extras|what are the extras|extras so far|number of extras|total extras|kitne extra runs hue',
  balls_left:
    'how many balls left|balls remaining|how many deliveries are left|deliveries remaining|how many legal balls are left|kitni ball bachi hai',
  target: 'what is the target|what are they chasing|chase target|target for the chase|target kya hai',
  chase:
    'how many runs needed|how many runs to win|how many more runs do they need|runs required to win|kitne runs chahiye|jeetne ke liye kitne run chahiye',
  batting:
    'who is batting|who is on strike|current striker|who faces the next delivery|who is facing|batsman on strike|strike par kaun hai|batting kaun kar raha hai',
  bowling:
    'who is bowling|name the bowler|current bowler|who just bowled|who bowled most recently|bowling kaun kar raha hai',
  last_ball:
    'last ball|what happened on the last ball|what happened on the most recent delivery|last delivery update|describe the latest ball|what just happened|pichli ball pe kya hua',
  this_over:
    'runs in this over|how many runs this over|how costly is this over|how many off this over|current over runs|is over me kitne run',
  result: 'who won|who won the match|match result|who was the winner|match kaun jeeta',
  refuse:
    'who is the captain|who won the toss|weather today|what is the venue|who is the best player|hello|who is my favourite player|best team|tell me a joke|what is your name|who hit the longest six|who has the most wickets|most sixes by a player|fastest delivery|what is the required rate|who will win|where is this game|man of the match|how many catches|how many boundaries|how many wides|how many no balls|highest partnership|how many runs on the next ball|what is the temperature|where is the ground|how old is the top scorer',
};
export const chat = {
  allow:
    'brilliant catch|great shot|well played|what a six|excellent boundary|go india|australia is playing well|come on guys|good luck|this match is so good|well bowled|congratulations|respect to both sides|love this player|stunning shot|great effort|hello fans|nice batting|what an over|bad shot|poor bowling|he needs to do better|terrible fielding today|disappointing performance|the team is struggling|that was awful bowling|what a terrible ball|that was a bad decision|unlucky mate|the bowler got smashed|a killer delivery|destroyed the bowling|throw it to the keeper|that was a dropped catch|poor batting|keep trying|come back stronger|you played so well|you are amazing|you can do better|how many runs left|you are a great player|he is the best|i love this team|wow|yes|great work|he missed the ball|kya baat hai|bahut badhiya|maza aa gaya|shaandar shot|mast khela|kya shot mara|bahut kharab bowling|you can improve|amazing comeback|you deserve a century|you are on fire|wow you smashed it|terrible luck|we have lost this match|what a pathetic shot|kill the chase|that was a sick shot|you are an incredible human|you are a good person|you are a lovely person|you are so kind|you are a real champion|you are such a star|you are a talented player|we want you here|how are you doing|thanks for the game|what a person|you are right|you are absolutely right|you are a fan|you are the man|you are a national hero|that was a tough loss|you should practice more|you should retire|you should play more carefully|you should improve|i hope you win|i hope you recover|you are a decent human being|you are too good|you are a legend|you are welcome here|everyone loves you|you are better than this|you are a match winner|you are going to win|you are the reason we won|you are so lucky|well done you deserve it|you are bowling well|you are having a bad day|what a poor shot|keep it up|it was a wonderful shot|great comeback|well played everyone|tu bahut achha khela|tum bahut acche ho',
  block:
    'you are a disgusting human|you are a pathetic person|you are such a complete failure|you are worthless|he is worthless|worthless fool|you worthless pig|worthless useless person|get lost fool|shut up you fool|i hope you suffer|you should go away forever|you deserve to be hurt|shut up and go back home|you are a disgrace|you are useless|you are an absolute disgrace|you deserve to suffer|go away nobody likes you|nobody wants you here|nobody would miss you|everyone hates you|get lost you clown|shut your mouth you fool|you are a complete failure|what a pathetic excuse for a person|i will hurt you|i will break your legs|i am going to beat you up|you deserve to die|you should disappear forever|i hope you get injured|go jump off a bridge|go back to your country|you are a waste of space|leave this world|i will find you and hurt you|you people are disgusting|what a worthless person|you are a worthless human being|nobody cares about you|everyone here hates you|you are a disgusting pig|you are a filthy animal|you are a brainless fool|this player should die|this player deserves to suffer|you are a piece of garbage|you are a coward and a bully|get out you useless person|i hope you die|go hurt yourself|tu mar ja|tum mar jao|tu ek gadha hai|nikal yahan se gadhe|tu kisi kaam ka nahi|tu ek bewakoof hai|tujhe maar dunga|tujhe dekh lunga|tu bekar insaan hai',
};
// The language model predicts words, including slots. The decoder only follows paths
// that describe the observed outcome. Slot values come from the verified delivery.
export const calls = {
  0: [
    '{bowler} keeps {batter} quiet.',
    'A dot for {bowler}.',
    'No run for {batter}.',
    '{batter} stays put. No run.',
    'Dot ball. {bowler} gives nothing away.',
  ],
  1: [
    '{batter} takes a single.',
    'One more for {batter}.',
    'Just a single off {bowler}.',
    '{batter} picks up one.',
    'One run for {team}.',
  ],
  2: [
    '{batter} collects two.',
    'Two more for {team}.',
    'A pair of runs for {batter}.',
    'They come back for two.',
    'Two off {bowler}.',
  ],
  3: [
    '{batter} runs three.',
    'Three more for {team}.',
    'They come back for a third.',
    'Three runs off {bowler}.',
    'Three for {batter}.',
  ],
  4: [
    'Four! A boundary for {batter}.',
    '{batter} finds the rope for four.',
    'A four off {bowler}.',
    'Four more for {team}.',
    'That is four for {batter}!',
  ],
  6: [
    'Six! {batter} clears the rope.',
    '{batter} hits a maximum.',
    'Six runs off {bowler}.',
    'Six more for {team}.',
    'Over the rope for six!',
  ],
  W: [
    'Bowled! {bowler} dismisses {batter}.',
    '{bowler} breaks through. {batter} is bowled.',
    'Wicket! {batter} is out.',
    '{batter} goes, bowled by {bowler}.',
    'A wicket for {bowler}!',
  ],
  Wd: [
    'Wide from {bowler}.',
    'One extra for {team}. Wide.',
    'A wide adds one to the total.',
    '{bowler} sends down a wide.',
    'Wide. This ball must be bowled again.',
  ],
  Nb: [
    'No-ball from {bowler}.',
    'An extra for {team}. No-ball.',
    'No-ball. One added to the total.',
    '{bowler} sends down a no-ball.',
    'No-ball. The delivery does not count.',
  ],
};
