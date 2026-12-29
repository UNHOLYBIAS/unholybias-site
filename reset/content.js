(function(root){
const TRIGGERS = {
  emotional:['Boredom','Loneliness','Anxiety','Stress','Frustration','Procrastination','Low mood','Tiredness'],
  environmental:['Alone at home','Phone in bed','Late-night browsing','Social media','Sexual imagery seen','After an argument','Unstructured time','Alcohol or other substances']
};
const TIMES = ['Early morning','Daytime','Evening','Late night'];
const ACTIVITIES = ['Exercise','Walking','Reading','Learning','Meditation','Time with people','Creative work','Cooking'];

const lv = (name,xp,desc,task) => ({name,xp,desc,task});
const LEVELS = [
 lv('Awakening',0,'You decided to look at the pattern honestly.','Read the first lesson.'),
 lv('Awareness',100,'You are noticing what happens before an urge.','Write down three personal triggers.'),
 lv('The Beginning',250,'A first routine is forming.','Complete one urge-surfing session on a calm day.'),
 lv('Discipline',500,'Small promises, kept.','Set a phone-free bedtime for three nights.'),
 lv('Resistance',850,'You have tools for hard moments.','Try the 10-minute delay once.'),
 lv('Consistency',1300,'Showing up matters more than intensity.','Tick at least two routines a day for a week.'),
 lv('Self-Control',1900,'You can pause between urge and action.','Complete a thought record.'),
 lv('Determination',2600,'You continue when motivation is low.','Write an if-then plan for your hardest hour.'),
 lv('Mental Strength',3500,'Discomfort is becoming tolerable.','Learn the lesson on stress and emotions.'),
 lv('Transformation',4500,'Your days are organised differently.','Add one meaningful weekly activity.'),
 lv('Stability',5700,'Routines carry some of the load.','Review your high-risk hours in Progress.'),
 lv('Resilience',7100,'Setbacks and bad days are information.','Read the lesson on managing setbacks.'),
 lv('Mastery',8700,'You know your own loop well.','Map one habit loop: cue, action, reward.'),
 lv('Freedom',10500,'More of your attention belongs to you.','Spend an evening on something you postponed.'),
 lv('Balance',12600,'Recovery sits inside a whole life.','Check sleep, movement and company for a week.'),
 lv('Confidence',15000,'Trust in yourself is built from evidence.','List what has changed since day one.'),
 lv('Reinvention',17800,'You are building, not only avoiding.','Set a 90-day goal unrelated to pornography.'),
 lv('Independence',21000,'You rely on skills more than on restrictions.','Decide which safeguards you still want.'),
 lv('Recovery',24600,'A long record of practice.','Write a maintenance plan for stressful periods.'),
 lv('Self-Mastery',28800,'Practice continues. This is not a finish line.','Revisit your reasons and update them.')
];

/* id, text, category, tier, tags */
const M = (id,text,cat,tier,tags=[]) => ({id,text,cat,tier,tags});
const MISSIONS = [
 M('walk10','Take a 10-minute walk outside','move',1,['Walking','Boredom','Alone at home']),
 M('move20','Spend 20 minutes exercising','move',2,['Exercise','Stress']),
 M('move30','Do 30 minutes of exercise that raises your breathing','move',3,['Exercise']),
 M('stretch','Stretch for 8 minutes before bed','move',1,['Tiredness','Anxiety']),
 M('mind5','Sit for 5 minutes and follow your breath','mind',1,['Meditation','Anxiety','Stress']),
 M('mind10','Complete a 10-minute mindfulness session','mind',2,['Meditation']),
 M('surf','Practise urge surfing on a calm moment','mind',3,['Meditation']),
 M('trig3','Write down three personal triggers and one early warning sign','think',1),
 M('cbt1','Complete one thought record from the Help screen','think',2,['Low mood','Anxiety']),
 M('ifthen','Write an if-then plan: "If X happens, I will do Y"','think',2,['Procrastination']),
 M('review','Look at your high-risk hours and plan tonight around them','think',3,['Late-night browsing']),
 M('nobed','Keep your phone out of bed tonight','env',1,['Phone in bed','Late-night browsing']),
 M('charge','Charge your phone outside the bedroom overnight','env',2,['Phone in bed']),
 M('block','Set up or check a website or app blocker','env',1,['Late-night browsing','Sexual imagery seen']),
 M('unfollow','Unfollow or mute five accounts that act as triggers','env',1,['Social media','Sexual imagery seen']),
 M('screenoff','No screens for the last hour before sleep','env',3,['Late-night browsing','Phone in bed']),
 M('sleep','Go to bed within 30 minutes of your planned time','health',1,['Tiredness']),
 M('water','Eat a proper meal and drink water before your hardest hour','health',1,['Tiredness','Stress']),
 M('wake','Get up at your planned time and get daylight early','health',2,['Low mood']),
 M('msg','Send a friendly message to someone you know','people',1,['Loneliness','Time with people']),
 M('call','Call or meet someone for at least 15 minutes','people',2,['Loneliness','Time with people','After an argument']),
 M('group','Arrange an activity with other people this week','people',3,['Loneliness','Unstructured time']),
 M('learn','Spend 30 minutes learning something new','grow',1,['Learning','Boredom','Reading']),
 M('task','Do 15 minutes of the task you are putting off','grow',1,['Procrastination','Frustration']),
 M('create','Spend 30 minutes making something','grow',2,['Creative work','Cooking','Boredom']),
 M('deep','Do 60 focused minutes on a personal goal with the phone away','grow',3,['Learning','Unstructured time'])
];

const ROUTINES = [['sleep','Consistent sleep time'],['move','Moved my body'],['phone','Phone out of bed'],['people','Real contact with someone']];

const ENV = [
 'Remove saved triggering content and clear related history',
 'Turn on a website blocker or your device content filter',
 'Mute or unfollow accounts that set off urges',
 'Decide where the phone sleeps, outside the bedroom if that helps',
 'If being alone with a screen is a trigger, move to a shared space',
 'Set a shutdown time and a simple evening routine',
 'Choose one person or professional you could contact'];

const ACTS = [['Walk',300,'Leave the room and walk. Notice five things you can see.'],['Push-ups',60,'As many comfortable reps as you like, against a wall or the floor.'],
 ['Squats',90,'Slow reps. Stop if anything hurts.'],['Stretching',180,'Neck, shoulders, hips. Breathe out into each stretch.'],['Slow breathing',180,'In for 4, out for 6. Keep it gentle.']];

const EMOTIONS = {
 'Boredom':['Name it: "I am bored, and that is allowed."','Pick a 10-minute task with a visible result.','Stand up and change rooms before choosing.'],
 'Loneliness':['Send one message now, even a short one.','Go where people are: a café, a shop, a shared room.','Plan one contact for tomorrow.'],
 'Anxiety':['Breathe in for 4 and out for 6, ten times.','Name 5 things you see, 4 you feel, 3 you hear.','Write the worry, then the next small step you control.'],
 'Stress':['Drop your shoulders and lengthen the exhale.','List what is urgent, and what can wait.','Take a short walk without your phone.'],
 'Frustration':['Move for two minutes to let the tension have somewhere to go.','Write what you wanted and what happened.','Delay any decision until the heat drops.'],
 'Procrastination':['Shrink the task to a 2-minute first step.','Set a 10-minute timer and only start.','Put the phone in another room while you work.']
};

const SURF = [
 [0,'Settle. Sit or stand comfortably. You do not need to make the urge go away.'],
 [.1,'Say to yourself: "An urge is here." Noticing is different from acting.'],
 [.22,'Where is it in your body? Chest, stomach, hands, face. Pick the strongest place.'],
 [.36,'Describe it like weather: warm or cool, tight or moving, large or small.'],
 [.5,'Thoughts may argue for acting. Let them be there. No fighting, no obeying.'],
 [.64,'Breathe around the sensation. Watch whether it rises, holds or falls.'],
 [.78,'Urges change. It may come in waves. Stay with this one breath by breath.'],
 [.9,'Notice how it is now compared with the start. Choose your next action on purpose.']
];

const S = {
 icd:['Kraus et al. (2018). Compulsive sexual behaviour disorder in the ICD-11. World Psychiatry','https://pmc.ncbi.nlm.nih.gov/articles/PMC5775124/'],
 who:['World Health Organization: ICD-11','https://icd.who.int/'],
 assess:['Assessment and treatment of CSBD (2024). Sexual Medicine Reviews','https://pmc.ncbi.nlm.nih.gov/articles/PMC11214846/'],
 meta:['López-Pinar, Esparza-Reig & Bőthe (2025). Psychotherapy for problematic pornography use: meta-analysis','https://pmc.ncbi.nlm.nih.gov/articles/PMC12231474/'],
 rct:['Bőthe et al. Hands-off: randomised feasibility trial of online self-help','https://pmc.ncbi.nlm.nih.gov/articles/PMC8987418/'],
 moral:['Grubbs et al. (2019). Pornography problems due to moral incongruence','https://pubmed.ncbi.nlm.nih.gov/30076491/'],
 dopa:['Schultz (2016). Dopamine reward prediction error coding','https://pmc.ncbi.nlm.nih.gov/articles/PMC4826767/'],
 habit:['Wood & Rünger (2016). Psychology of habit. Annual Review of Psychology','https://dornsife.usc.edu/wendy-wood/wp-content/uploads/sites/183/2023/10/wood.runger.2016.pdf'],
 mbrp:['Witkiewitz et al. (2013). Mindfulness-Based Relapse Prevention: hypothesised mechanisms','https://pmc.ncbi.nlm.nih.gov/articles/PMC3699602/'],
 mbrp2:['Witkiewitz et al. (2014). Mindfulness-based treatment to prevent addictive behaviour relapse','https://pmc.ncbi.nlm.nih.gov/articles/PMC5441879/'],
 apa:['American Psychological Association: What is Cognitive Behavioral Therapy?','https://www.apa.org/ptsd-guideline/patients-and-families/cognitive-behavioral']
};
const L = (id,title,body,src,q,opts,a) => ({id,title,body,src:src.map(k => S[k]),q,opts,a});
const LESSONS = [
 L('compulsive','Understanding compulsive behaviour',[
  'ICD-11, the World Health Organization classification, includes compulsive sexual behaviour disorder. It is listed as an impulse control disorder, not as an addiction.',
  'The core idea is a persistent pattern, typically over six months or more, of failing to control intense sexual urges, with marked distress or harm to important areas of life. Examples include neglecting health or responsibilities, repeated unsuccessful attempts to cut down, and continuing despite harm.',
  'A high sex drive, frequent masturbation or watching pornography do not by themselves mean someone has a disorder. Distress that comes only from moral disapproval is not enough for the diagnosis either.',
  'This app cannot diagnose you. That takes an individual assessment by a qualified clinician.'],['icd','who'],
  'Which is enough on its own for an ICD-11 diagnosis?',['Watching pornography often','Feeling guilty because of personal values','Neither of these'],2),
 L('values','Distress, values and self-labels',[
  'Some people feel "addicted" mainly because their use conflicts with their moral or religious values. Researchers call this moral incongruence, and it can cause real distress.',
  'It is worth asking two separate questions: "Can I control this?" and "Does this clash with what I believe in?" Both matter, and they may call for different help.',
  'Harsh self-judgment is not a treatment. Your values can be a reason to change without your being broken.'],['moral'],
  'Moral incongruence means:',['Brain damage','Behaviour that conflicts with your own values','A type of medication'],1),
 L('reward','Reward learning and habit formation',[
  'Brains learn which actions and situations tend to be followed by something rewarding. After many repetitions, the situation itself can start the wish to act.',
  'This is ordinary learning. It is also why changing surroundings and rehearsing other responses can help: you are practising new links.'],['dopa','habit'],
  'Why can a situation alone start an urge?',['It has been repeatedly paired with a reward','Willpower is gone forever','Dopamine runs out'],0),
 L('dopamine','Dopamine: what it does and common myths',[
  'Many midbrain dopamine neurons signal a reward prediction error: more activity when something is better than expected, little change when it is fully expected, and a dip when it is worse.',
  'So dopamine is better described as a learning signal than as a simple "pleasure chemical".',
  'You cannot empty or "detox" dopamine by abstaining, and a dopamine detox is not a medical requirement. This app makes no claim that pornography permanently damages the brain, or that abstinence guarantees neurological recovery.'],['dopa'],
  'A better description of this dopamine signal is:',['A toxin to flush out','A learning signal about better or worse than expected','A fixed pleasure tank'],1),
 L('triggers','Psychological triggers',[
  'A trigger is anything that reliably comes before an urge: a feeling, a place, a time, a device, a thought.',
  'Triggers differ between people. Logging them here lets you check your own pattern instead of guessing. A small number of entries can mislead, so treat early patterns as hints.'],['mbrp2'],
  'The best way to know your triggers is to:',['Copy a list from a forum','Record your own and look for repeats','Avoid thinking about them'],1),
 L('loops','Habit loops',[
  'A habit is often described as cue, action and reward. Repeated actions in a stable context become more automatic and depend less on a conscious goal.',
  'Three places to intervene: change or avoid the cue, make the action harder to start, and give yourself another way to meet the need.'],['habit'],
  'Keeping the phone out of the bedroom mainly changes the:',['Cue and ease of access','Past','Diagnosis'],0),
 L('impulse','Impulse control',[
  'An urge is an experience; acting is a behaviour. The skill is lengthening the gap between them.',
  'Delay, distance from the device and a pre-written if-then plan reduce how much you must decide in the hardest moment. Habit research suggests context matters a great deal, so do not rely on willpower alone.'],['habit','apa'],
  'In a strong urge it helps to:',['Decide everything from scratch','Use a plan made earlier','Argue with every thought'],1),
 L('stress','Stress and emotional regulation',[
  'People may use pornography to change how they feel: to escape boredom, stress, loneliness or low mood.',
  'Ask what the urge is offering. If it is relief, comfort or stimulation, look for another source of that. Strong or lasting anxiety or depression deserves its own professional care.'],['mbrp','assess'],
  'A useful question during an urge is:',['What is this urge offering me right now?','Why am I a bad person?','How do I never feel anything?'],0),
 L('cbt','Cognitive behavioral therapy (CBT)',[
  'CBT looks at links between situations, thoughts, feelings and actions, and practises more helpful ways of thinking and responding. It usually focuses on present difficulties.',
  'For problematic pornography use, a 2025 meta-analysis of 20 studies found that psychotherapy, mostly CBT and ACT, reduced symptoms and use. The authors rated the evidence as limited: few controlled studies, self-reported outcomes, mostly male samples.',
  'The worksheets here borrow CBT methods. They are not therapy with a trained clinician.'],['apa','meta'],
  'The evidence for therapy in this area is:',['Proof of a guaranteed cure','Promising, with real limitations','Nonexistent'],1),
 L('mbrp','Mindfulness-based relapse prevention',[
  'Mindfulness-Based Relapse Prevention combines cognitive behavioural relapse-prevention skills with meditation. It targets craving and difficult feelings.',
  'Urge surfing means observing an urge with curiosity, without obeying or suppressing it, while it changes.',
  'Most research on this programme concerns alcohol and drug use. Applying it to pornography is reasonable but much less tested.'],['mbrp','mbrp2'],
  'Urge surfing asks you to:',['Suppress every thought','Observe the urge without acting on it','Act quickly so it stops'],1),
 L('setbacks','Managing setbacks',[
  'A lapse is one event. Relapse-prevention approaches treat it as something to learn from, not proof that change is impossible.',
  '"I have ruined everything" is a thought that can turn one episode into many. A kinder and more accurate one: "That happened. What led to it, and what will I change?"',
  'Your learning, levels and history stay after a setback.'],['mbrp2'],
  'After a setback, the most useful step is:',['Punish yourself','Review what led to it and adjust the plan','Delete your history'],1),
 L('selfhelp','What self-help can and cannot do',[
  'A randomised feasibility study of a six-week online self-help programme for problematic pornography use reported encouraging early results, with high drop-out being a challenge for online programmes.',
  'That study tested its own programme, not this app. This app has not been clinically tested.'],['rct'],
  'Has this app been clinically tested?',['Yes','No','Only the timer'],1),
 L('help','When to seek professional help',[
  'Consider a licensed psychologist, psychiatrist or therapist experienced in compulsive sexual behaviour if you cannot control the behaviour despite repeated efforts; if it harms relationships, work, study, money or health; if it involves risky or illegal situations; or if you also struggle with depression, anxiety, trauma, substance use or major changes in mood or energy.',
  'If you are thinking about harming yourself or feel unsafe, contact local emergency services or someone you trust now. Do not wait for an app.',
  'Seeking help is not failure. A clinician can assess what is going on and tailor treatment.'],['icd','assess'],
  'Professional help is:',['Only for people who have failed','A sensible step when control or wellbeing suffers','Not useful for this'],1)
];

const C = {TRIGGERS,TIMES,ACTIVITIES,LEVELS,MISSIONS,ROUTINES,ENV,ACTS,EMOTIONS,SURF,LESSONS};
if (typeof module !== 'undefined') module.exports = C; else root.CONTENT = C;
})(this);
