export const tunings = [
  ['tizita-major', 'Tizita Major', 'ትዝታ ማዠር', [0, 2, 4, 7, 9, 12]],
  ['anchihoye', 'Anchihoye Lene', 'አንቺ ሆዬ ለኔ', [0, 1, 5, 6, 9, 12]],
  ['bati', 'Bati Major', 'ባቲ', [0, 4, 5, 7, 11, 12]],
  ['ambassel', 'Ambassel', 'አምባሰል', [0, 1, 5, 7, 8, 12]],
  ['tizita-minor', 'Tizita Minor', 'ትዝታ ማይነር', [0, 2, 3, 7, 8, 12]],
  ['tizita-second', 'Tizita 2nd', 'ትዝታ 2ኛ', [0, 2, 5, 7, 10, 12]],
  ['tizita-third', 'Tizita 3rd', 'ትዝታ 3ኛ', [0, 3, 5, 8, 10, 12]],
  ['ambassel-mix', 'Ambassel Mixolydian', 'አምባሰል ሚክሶሊዲያን', [0, 2, 5, 7, 9, 12]],
  ['bati-minor', 'Bati Minor', 'ባቲ ማይነር', [0, 3, 5, 7, 10, 12]],
  ['bati-lydian', 'Bati Lydian', 'ባቲ ሊዲያን', [0, 4, 6, 7, 11, 12]],
].map(([id, name, am, offsets]) => ({ id, name, am, offsets }));

export const routine = [
  { id: 'tune', title: 'Tune & orient', minutes: 3, icon: 'sliders', description: 'Play strings 1–6 slowly. Listen for a clear tone and let the octave ring.', tool: 'tuning' },
  { id: 'voice', title: 'Warm up your voice', minutes: 4, icon: 'wave', description: 'Relax your jaw and shoulders. Hum gently, then sing “la” in a comfortable range.', tool: 'ear' },
  { id: 'fingers', title: 'Build finger independence', minutes: 5, icon: 'music', description: 'Alternate strings 3–4 and 4–5 at an easy pace. Rest whenever you feel tension.', tool: 'lesson:finger-pairs' },
  { id: 'rhythm', title: 'Find a steady pulse', minutes: 5, icon: 'clock', description: 'Count four beats aloud as you pluck. Listen for even spacing, not speed.', tool: 'lesson:steady-pulse' },
  { id: 'melody', title: 'Listen, play & sing', minutes: 6, icon: 'book', description: 'Play one short phrase, hum it back, then try singing it while you pluck.', tool: 'lesson:sing-and-play' },
  { id: 'mezmur', title: 'Study one mezmur phrase', minutes: 5, icon: 'music', description: 'Read the string numbers, then use a trusted singer or recording for the phrasing.', tool: 'library' },
  { id: 'reflect', title: 'Cool down & reflect', minutes: 2, icon: 'chart', description: 'Rest your hands. Name one thing that improved and one thing to revisit tomorrow.' },
];

export const lessons = [
  { id: 'first-strings', level: 'Beginner', title: 'Your first six strings', description: 'Meet the krar and play your first scale.', bpm: 60, pattern: '123456 654321', focus: ['Rest the resonator securely and keep your wrist loose.', 'In Tizita Major, pluck each string softly from 1 to 6. String 6 repeats the root an octave higher.', 'Play back down without looking. Repeat until each note sounds clean.'] },
  { id: 'adjacent-strings', level: 'Beginner', title: 'Adjacent strings', description: 'Move between neighbors with a relaxed hand.', bpm: 60, pattern: '1212 2323 3434 4545 5656', focus: ['Place your hand comfortably over a nearby pair of strings.', 'Alternate one pluck on each beat. Notice how little movement is needed.', 'Move to the next pair only when both notes speak clearly.'] },
  { id: 'finger-pairs', level: 'Beginner', title: 'Finger independence', description: 'Give your quieter fingers time to develop.', bpm: 65, pattern: '3434 4545 3535 4543', focus: ['Begin with 3–4, then try 4–5. Let your hand rest between groups.', 'Repeat the groups with similar volume on both notes.', 'Try five relaxed repetitions at this tempo before speeding up.'] },
  { id: 'steady-pulse', level: 'Beginner', title: 'A steady pulse', description: 'Make repeated notes and rests feel even.', bpm: 65, pattern: '1111 2222 3434 5-1-', focus: ['Count “one, two, three, four” aloud before playing.', 'Give every number one beat and let a dash carry the previous note for one beat.', 'Play the phrase with the reference, then try it without audio.'] },
  { id: 'wide-jumps', level: 'Intermediate', title: 'Wide jumps', description: 'Find distant strings without reaching hard.', bpm: 70, pattern: '1515 2626 4141 531-', focus: ['Locate the destination string before plucking.', 'Use small, economical movements and keep the tone even.', 'Practice in two-note groups, then connect the whole line.'] },
  { id: 'ear-training', level: 'Intermediate', title: 'Recognize a string by ear', description: 'Hear the difference before you name it.', bpm: 70, pattern: '1213 1415 161-', focus: ['Play string 1 first to establish a home note.', 'Hum the second note of each pair before looking at its number.', 'Use the ear quiz to identify strings 1–6 from their pitches.'] },
  { id: 'subdivisions', level: 'Intermediate', title: 'Rhythm & subdivisions', description: 'Fit two notes inside the same beat.', bpm: 80, pattern: '1232 3432 4543 211-', focus: ['Clap four quarter notes and count “one and two and”.', 'Play the pattern with one note per beat, then select two notes per beat.', 'Keep your foot tapping at the original pace as your fingers move faster.'] },
  { id: 'sing-and-play', level: 'Intermediate', title: 'Sing while you play', description: 'Join a gentle voice to a simple krar line.', bpm: 70, pattern: '123- 321- 345- 543-', focus: ['Listen to one group, then hum it without playing.', 'Pluck only the first note while singing the rest.', 'Add the other plucks once the sung phrase feels easy. Transpose if the pitch is uncomfortable.'] },
  { id: 'melodic-memory', level: 'Advanced', title: 'Play from memory', description: 'Learn phrases by listening, not only reading.', bpm: 80, pattern: '1324 3543 1231 5-1-', focus: ['Listen to one group twice before lifting your hand.', 'Turn away from the numbers, hum the line and find it on the krar.', 'Connect the phrases, then record yourself and compare the phrasing.'] },
  { id: 'qenet-color', level: 'Advanced', title: 'Compare qenet colors', description: 'Hear how the same fingering changes character.', bpm: 75, pattern: '1234 5432 351-', focus: ['Play the exercise in Tizita Major, then keep the same key and switch to Tizita Minor.', 'Compare strings 3 and 5; sing each change before playing.', 'Repeat with Bati and Anchihoye and describe what you hear.'] },
  { id: 'mezmur-phrasing', level: 'Advanced', title: 'Mezmur phrasing', description: 'Let the sung text guide the ornament and rhythm.', bpm: 70, pattern: '123- 234- 321-', focus: ['Choose a source recording from the library and listen to one short passage.', 'Listen for breath, text stress and the end of each phrase. The practice pattern below is a drill, not a hymn.', 'Check any numbered transcription with a singer who knows the same version.'] },
  { id: 'accompaniment', level: 'Advanced', title: 'Accompany a congregation', description: 'Support the singing without crowding it.', bpm: 65, pattern: '1--- 5--- 1--- 1---', focus: ['Ask the group leader which key and version they sing, and when accompaniment is appropriate.', 'Give a clear starting pitch. Rehearse a sparse pulse under the singers and leave space for breaths.', 'Follow the lead singer’s cues rather than imposing the practice tempo. Review one verse together.'] },
];

const notebook = 'Supplied krar teaching-book transcription';
const churchArchive = 'https://ethiopianorthodox.org/churchmusic/mezmuretewhedo/series.html';

export const songs = [
  { id: 'hager-alen', am: 'ሀገር አለን', title: 'Hager Alen', tuning: 'bati-lydian', source: `${notebook}, p. 115`, lang: 'am', lyricStatus: 'partial', lyricSource: notebook, lyrics: 'ሀገር አለን እኛ በሰማያት ርስት አለን በሰማያት\nአምላካችን እኛ በሰማያት', notation: '5111 445151 12343 432334\n5111 445151 12343 43221 2323 3\n4151 15432 2321 23245\n1323 43254_ 4151 234151_\nRepeat the preceding two lines twice.\n4441 51 5154334\n222434 343211 1_\n4441 51 5154334\n222434 3432151 1_ /2/' },
  { id: 'selam-leki', am: 'ሰላም ለኪ', title: 'Selam Leki', tuning: 'tizita-third', source: `${notebook}, p. 101`, lang: 'gez', lyricStatus: 'partial', lyricSource: notebook, lyrics: 'ሰላም ለኪ እንዘ ንሰግድ ንብለኪ\nማርያም እምነ ንስተበቁዓኪ', notation: '332151 1_ 412332 234 4_\n2345 1232 2_ 41232151 1_\n12321232 2_ 3433 333 3_\n42451 111 451_ 2345444 4_\n45345 1232 2_ 41232151 1_ 412321234 33 333', recordingCredit: 'Ethiopian Orthodox Tewahedo Church · Mezmur Ze Tinsae', link: 'https://www.ethiopianorthodox.org/churchmusic/zema%20timehert%20bet/mezmur%20ze%20tinsae.html', audio: 'https://www.ethiopianorthodox.org/churchmusic/zema%20timehert%20bet/mahlet%20yared/6%20aququam%20zemezmur%20zetekle/45%20%20mezmrur%20zefasika/0%20%20ztinae%20beal.mp3' },
  { id: 'esey-nega', am: 'እሰይ ነጋ', title: 'Esey Nega', tuning: 'tizita-second', source: `${notebook}, pp. 95–96`, lang: 'am', lyricStatus: 'partial', lyricSource: notebook, lyrics: 'እሰይ ነጋ /2/ ለማመስገንህ ነው', notation: '32154 15431 1212 222 2_\n234554 123454 234554 1212 22 2_\n345115 123454\n345115 1212 22 2_\nRepeat the last two lines twice.', recordingCredit: 'Liqe Mezemran Tewodros Yosef · Mahtot Tube', link: 'https://www.youtube.com/watch?v=Gu_88l0yQvM', video: 'Gu_88l0yQvM' },
  { id: 'yemitsema', am: 'የምትሰማ', title: 'Yemitsema', tuning: 'tizita-minor', source: `${notebook}, pp. 88–89`, notation: '1511 234154 4_\n1511 123432 2_\n1511 234154 4_\n15431 5123232 2 15431 512121 1' },
  { id: 'yehenen-gubae', am: 'ይህንን ጉባኤ', title: 'Yehenen Gubae', tuning: 'tizita-major', source: `${notebook}, p. 57`, notation: '4112 3332 4555 4544 4_ /2/\n4434 332 4434332 251 244 4_\n4434 332 4434332 251 111' },
  { id: 'egziabher-yimesgen', am: 'እግዚአብሔር ይመስገን', title: 'Egziabher Yimesgen', tuning: 'tizita-major', source: `${notebook}, p. 57`, notation: '24 1 121 1_ 45432454 4_ /2/\n5445 12 344 4_ 5445 12 341 251 111 23_ 3_ እሺ_ /2/' },
  { id: 'semay-teum', am: 'ሰማይ ጥዑም', title: 'Semay Teum', tuning: 'tizita-third', source: `${notebook}, p. 102 (title reading provisional)`, notation: '2234 4_ 244433 3 2213 333333 3_\n22343 331 451 512 2 /2/ 2213 333333 3_' },
  { id: 'sebhat', am: 'ስብሐት ለእግዚአብሔር', title: 'Sebhat LeEgziabher', source: 'Ethiopian Orthodox Tewahedo Church · Mezmure Tewahedo, no. 3', link: churchArchive, audio: 'https://ethiopianorthodox.org/churchmusic/mezmuretewhedo/no3/06%20sebhat%20legziabher%20.mp3' },
  { id: 'medhanealem', am: 'አምላክ መድኃኔ ዓለም', title: 'Amlak Medhane Alem', source: 'Ethiopian Orthodox Tewahedo Church · Mezmure Tewahedo, no. 3', link: churchArchive, audio: 'https://ethiopianorthodox.org/churchmusic/mezmuretewhedo/no3/10%20amlak%20medhanealem.mp3' },
  { id: 'abetu', am: 'አቤቱ ፈጣሪያችን', title: 'Abetu Fetariyachin', source: 'Ethiopian Orthodox Tewahedo Church · Mezmure Tewahedo, no. 2', link: churchArchive, audio: 'https://ethiopianorthodox.org/churchmusic/mezmuretewhedo/no2/05%20abetu%20fetariachin.mp3' },
];
