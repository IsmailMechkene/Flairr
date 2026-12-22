// Fake people and content for a lively demo. All text; images are links
// (Picsum photos picked by hand to fit each post, public-domain bread photos
// from Wikimedia Commons). Nothing is uploaded to Supabase Storage.

const picsum = (id, w = 1200, h = 800) => `https://picsum.photos/id/${id}/${w}/${h}`;

export const USERS = [
  {
    key: 'amira', name: 'Amira Belkacem', country: 'Algeria', birthdate: '1999-04-12', portrait: 'women/44',
    bio: 'Painting a little every day. Mostly watercolor, mostly mistakes, always fun.',
    journey: '100 days of watercolor',
    posts: [
      { text: 'Day 1 of 100. Bought a cheap set and one good brush. Painted a lemon. It looks like a potato, but it’s MY potato. #watercolor' },
      { text: 'Day 12: learned the hard way that you have to wait for a layer to dry before adding the next one. Muddy sky, lesson learned.' },
      { text: 'Day 37: today’s reference photo, cherry blossoms on my street. Painting them loose, wet on wet, tomorrow. #watercolor #100days', image: picsum(82) },
      { text: 'Day 58: the view from my window at sunset, and the one I tried to paint. Getting the light right took four attempts.', image: picsum(62) }
    ]
  },
  {
    key: 'yassine', name: 'Yassine Haddad', country: 'Tunisia', birthdate: '1997-09-03', portrait: 'men/32',
    bio: 'Software dev by day, terrible guitarist by night. Getting less terrible.',
    journey: 'Learning fingerstyle guitar',
    posts: [
      { text: 'Week 1: my fingertips hurt and the F chord is a myth invented to make beginners quit. Not quitting. #guitar', image: picsum(145) },
      { text: 'Week 6: played a full song without stopping. Badly, but without stopping. Recorded it so future me can laugh.' },
      { text: 'Finally nailed the travis picking pattern at 80 bpm. Metronome is my best friend and worst enemy. #fingerstyle' }
    ]
  },
  {
    key: 'lea', name: 'Léa Martin', country: 'France', birthdate: '1994-01-27', portrait: 'women/68',
    bio: 'Couldn’t run 2 km last year. Training for a marathon now. Slowly.',
    journey: 'Road to my first marathon',
    posts: [
      { text: 'First long run over 15 km this morning. Rain the whole way. Weirdly loved it. #running #marathontraining', image: picsum(17) },
      { text: 'Rest day thoughts: the hardest part of training isn’t the running, it’s going to bed early on a Friday.' },
      { text: '28 km done. Legs are sore but the plan is working. 6 weeks to race day!', image: picsum(103) },
      { text: 'Tried energy gels for the first time on a long run. Verdict: they work, they taste like sweet glue.' }
    ]
  },
  {
    key: 'omar', name: 'Omar Benali', country: 'Morocco', birthdate: '2001-06-18', portrait: 'men/75',
    bio: 'Self-taught developer building tiny useful things. Shipping > perfect.',
    journey: 'Building my first SaaS',
    posts: [
      { text: 'Started building a small invoicing tool for freelancers. Goal: first paying user before summer. #buildinpublic', image: picsum(2) },
      { text: 'Spent 3 days on auth. Should have used a library on day one. Classic.' },
      { text: 'Landing page is live! 40 signups for the waitlist in two days. Small numbers but I’m smiling. #indiehacker', image: picsum(0) }
    ]
  },
  {
    key: 'sofia', name: 'Sofia Rossi', country: 'Italy', birthdate: '1996-11-05', portrait: 'women/21',
    bio: 'Flour everywhere. Sourdough, focaccia, and the occasional disaster.',
    journey: 'Sourdough from scratch',
    posts: [
      { text: 'Meet Gino, my sourdough starter. Day 4 and he’s finally bubbling. #sourdough' },
      { text: 'First loaf: flat as a pancake but the crumb tasted amazing. Starter wasn’t ready yet.', image: 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/1b/2009-365-105_Greatest_Thing_Since_Sliced_%28Homemade%29_Bread_%283446051727%29.jpg/1280px-2009-365-105_Greatest_Thing_Since_Sliced_%28Homemade%29_Bread_%283446051727%29.jpg' },
      { text: 'Loaf number 9 and look at that ear! Higher hydration + a longer cold proof made the difference. #breadmaking', image: 'https://upload.wikimedia.org/wikipedia/commons/thumb/6/67/Loaf_of_sourdough_bread_cooling.jpg/1280px-Loaf_of_sourdough_bread_cooling.jpg' },
      { text: 'Sliced into loaf number 10 and the crumb is finally open and airy. Gone in ten minutes.', image: 'https://upload.wikimedia.org/wikipedia/commons/thumb/f/ff/Sliced_loaf_of_sourdough_bread.jpg/1280px-Sliced_loaf_of_sourdough_bread.jpg' }
    ]
  },
  {
    key: 'karim', name: 'Karim Mansour', country: 'Egypt', birthdate: '1992-02-14', portrait: 'men/46',
    bio: 'Walking around with a camera, trying to notice things.',
    journey: 'A photo a day',
    posts: [
      { text: 'Day 1 of a photo a day. Rule: no photo, no sleep. #streetphotography', image: picsum(91) },
      { text: 'Learning to shoot in manual mode. Half my photos are too dark, the other half too bright. Progress?', image: picsum(22) },
      { text: 'Golden hour on the old market street. Waited 20 minutes for someone to walk into the light. Worth it.', image: picsum(57) }
    ]
  },
  {
    key: 'nadia', name: 'Nadia Trabelsi', country: 'Tunisia', birthdate: '2000-08-22', portrait: 'women/12',
    bio: 'Learning Japanese one kanji at a time. 日本語を勉強しています。',
    journey: 'Japanese: N5 to N4',
    posts: [
      { text: 'Finished hiragana AND katakana this month. Kanji, I’m coming for you. #japanese #languagelearning' },
      { text: 'Passed the N5 practice test with 82%! Listening is still my weakest part.' },
      { text: 'Had my first 10-minute conversation with a language partner from Osaka. I understood maybe 60%. Best 10 minutes of my week.' }
    ]
  },
  {
    key: 'lucas', name: 'Lucas Silva', country: 'Brazil', birthdate: '1998-03-30', portrait: 'men/11',
    bio: 'Bouldering 3x a week. Forearms of steel, fingers of paper.',
    journey: 'From V0 to V5',
    posts: [
      { text: 'Sent my first V3 today after 2 weeks of trying! Heel hook finally clicked. #bouldering' },
      { text: 'Rest week. Turns out fingers need recovery too, who knew (everyone, everyone knew).' },
      { text: 'Took my climbing outside for the first time this weekend. Real rock is SO much harder than plastic. #bouldering', image: picsum(136) }
    ]
  },
  {
    key: 'ines', name: 'Ines Garcia', country: 'Spain', birthdate: '1995-05-09', portrait: 'women/90',
    bio: 'Growing food on a tiny balcony. 3 m² of jungle.',
    journey: 'Balcony garden, season one',
    posts: [
      { text: 'Planted tomatoes, basil and chili peppers in pots. First sprouts already! #balconygarden', image: picsum(55) },
      { text: 'Aphids attacked my basil. Dish soap and water spray seems to be winning so far.' },
      { text: 'First harvest! A handful of raspberries from the pot I almost gave up on. Ate them standing on the balcony like a proud parent. #growyourown', image: picsum(102) }
    ]
  },
  {
    key: 'mehdi', name: 'Mehdi Saidi', country: 'Tunisia', birthdate: '1993-12-01', portrait: 'men/52',
    bio: 'Chess improver. Losing games so you don’t have to.',
    journey: 'Chess: 1200 to 1600',
    posts: [
      { text: 'Rapid rating: 1212. Goal: 1600 by the end of the year. Doing 20 puzzles a day. #chess' },
      { text: 'Lost 6 games in a row today. All to the same opening trap. Studying it tonight.' },
      { text: 'Crossed 1400! Endgame practice paid off: won two games I would have drawn a month ago.' }
    ]
  }
];

export const SPACES = [
  { name: 'Watercolor Corner', owner: 'amira', avatar: picsum(82, 400, 400), cover: picsum(106, 1500, 500), members: ['karim', 'ines', 'sofia', 'nadia'],
    bio: 'Share your paintings, ask for feedback, swap tips. All levels welcome.',
    posts: [
      { by: 'karim', text: 'Any tips for painting skies without blooms? Mine always end up with weird edges.' },
      { by: 'amira', text: 'Weekly challenge: paint something on your desk, 20 minutes max. Post it here!' }
    ] },
  { name: 'Runners Club', owner: 'lea', avatar: picsum(17, 400, 400), cover: picsum(142, 1500, 500), members: ['lucas', 'omar', 'mehdi', 'ines'],
    bio: 'From couch to marathon. Training logs, shoe talk, race reports.',
    posts: [
      { by: 'lucas', text: 'Thinking of doing a 10k in the spring. Is 12 weeks enough to go from 5k to 10k?' },
      { by: 'lea', text: 'Long run Sunday? Share your distance and how it felt.' }
    ] },
  { name: 'Builders & Side Projects', owner: 'omar', avatar: picsum(6, 400, 400), cover: picsum(60, 1500, 500), members: ['yassine', 'mehdi', 'nadia'],
    bio: 'People building things on nights and weekends. Share progress, get feedback.',
    posts: [
      { by: 'yassine', text: 'What stack are you all using for side projects? I keep changing mine instead of shipping.' },
      { by: 'omar', text: 'Rule of the space: post one thing you shipped this week, however small.' }
    ] },
  { name: 'Home Bakers', owner: 'sofia', avatar: 'https://upload.wikimedia.org/wikipedia/commons/thumb/f/ff/Sliced_loaf_of_sourdough_bread.jpg/1280px-Sliced_loaf_of_sourdough_bread.jpg', cover: picsum(112, 1500, 500), members: ['ines', 'amira', 'lea', 'karim'],
    bio: 'Bread, cakes, pastries and flour-covered kitchens.',
    posts: [
      { by: 'ines', text: 'My starter smells like nail polish remover. Is it dead or just hungry?' },
      { by: 'sofia', text: 'Share your best focaccia topping. Mine: cherry tomatoes and olives.' }
    ] }
];

/** Comment lines that fit most progress posts. */
export const COMMENTS = [
  'This is so good, keep going!',
  'Love seeing your progress on this.',
  'Wow, huge improvement from your first post.',
  'How long did this take you?',
  'Saving this for motivation.',
  'Same thing happened to me, it gets easier!',
  'You make me want to start something new.',
  'Honestly impressive.',
  'Proud of you, this is real progress.',
  'Any tips for a beginner?',
  'The consistency is what gets me. Respect.',
  'Can’t wait to see where you are in a month.',
  'This made my day 😄',
  'Okay this is beautiful.'
];

export const REPLIES = [
  'Thank you!! Means a lot.',
  'Haha thanks, it took a while 😅',
  'Thanks! Start small and do a little every day.',
  'Appreciate it, more coming soon!',
  'You should try it too!'
];

export const CONVERSATIONS = [
  { a: 'amira', b: 'karim', lines: [
    ['karim', 'Your sunset painting is amazing. Do you ever paint from photos?'],
    ['amira', 'Thank you! Yes, mostly from photos, I’m too slow to paint outside 😅'],
    ['karim', 'If you want I can send you some of my street shots to paint from'],
    ['amira', 'Oh I’d love that! The market one from last week would be perfect'],
    ['karim', 'Deal. Sending them tonight']
  ] },
  { a: 'lea', b: 'lucas', lines: [
    ['lucas', 'Saw you joined Runners Club. How many km a week are you doing now?'],
    ['lea', 'Around 50 right now, peaking at 65 before the taper'],
    ['lucas', 'That’s wild. I’m at 15 and dying haha'],
    ['lea', 'Everyone starts there! Just add a little each week']
  ] },
  { a: 'omar', b: 'yassine', lines: [
    ['yassine', 'Your landing page looks clean. What did you use?'],
    ['omar', 'Plain HTML and a bit of CSS honestly. Didn’t want to overthink it'],
    ['yassine', 'Respect. I’ve rewritten mine three times 😭'],
    ['omar', 'Ship the ugly version, fix it later!']
  ] },
  { a: 'nadia', b: 'mehdi', lines: [
    ['mehdi', 'Congrats on the N5 practice test!'],
    ['nadia', 'Thanks!! How’s the chess going?'],
    ['mehdi', 'Just crossed 1400, finally'],
    ['nadia', 'Let’s go! 1600 by December']
  ] }
];

/** Profile covers: landscapes from Picsum (fixed photo ids, checked by eye). */
export const COVER_IDS = [10, 11, 13, 16, 28, 29, 46, 54, 66, 110];
