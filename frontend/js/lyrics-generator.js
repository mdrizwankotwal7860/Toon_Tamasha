/**
 * TOON TAMASHA - Offline Multilingual Comedy Lyrics Generator
 * Uses local comedy song templates (NOT external paid AI) across
 * Hindi, Hinglish, Kannada, English, and Hindi-Kannada Mix.
 */

const TEMPLATES = {
  hinglish: {
    label: "Hinglish",
    build: (topic) => ({
      title: `${topic} Wala Tamasha`,
      sections: [
        { role: "Funny Intro", text: `Arre suno bhaiya! Aaj ka topic hai: ${topic} — mic pakad lo, drama shuru!` },
        { role: "Relatable Situation", text: `Subah uthte hi ${topic} ka tension sar pe chadh jaata hai, chai bhi thandi ho jaati hai!` },
        { role: "Catchy Verse", text: `Humne socha smart banenge, ${topic} ko handle kar lenge, par phone dekh ke 2 ghante waste ho gaye!` },
        { role: "Chorus", text: `Oye ${topic}, kyun satata hai yaar! Toon Tamasha mein sab gaayein baar baar!` },
        { role: "Punchline", text: `Google pe search kiya solution, toh ad aa gaya samosa ka!` },
        { role: "Funny Ending", text: `Chhodo yaar, full volume bajaao aur dance-sing karo — kal dekhenge ${topic}!` },
      ],
    }),
  },
  hindi: {
    label: "Hindi",
    build: (topic) => ({
      title: `${topic} Ki Dastaan`,
      sections: [
        { role: "Funny Intro", text: `Namaste doston! Aaj pesh hai ek dukh-bhari par mazedaar kahani: ${topic}!` },
        { role: "Relatable Situation", text: `Jab bhi ${topic} saamne aata hai, dil bolta hai 'aaj chutti le lo bhai'!` },
        { role: "Catchy Verse", text: `Bade plan banaye the humne diary mein likh kar, par neend ne saara time table palat diya!` },
        { role: "Chorus", text: `Arre ${topic}, tera kya kehna! Hansi rukti nahi aur gaana hai behna!` },
        { role: "Punchline", text: `Mummy ne dekha aur boli — 'pehle paani toh pee le beta!'` },
        { role: "Funny Ending", text: `Taali bajao sab milke, yeh tha Bakwaas Studio ka superhit geet!` },
      ],
    }),
  },
  kannada: {
    label: "Kannada",
    build: (topic) => ({
      title: `${topic} Super Comedy Haadu`,
      sections: [
        { role: "Funny Intro", text: `Namaskara Bengaluru! Ivattu namma special topic: ${topic} — full josh-alli haadona!` },
        { role: "Relatable Situation", text: `Prati dina ${topic} nodidre tale tirugutte guru, ondu filter coffee beke beku!` },
        { "role": "Catchy Verse", text: `Plan madidvi full serious-agi, aadre friends karedaaga pani puri tinnakke hodvi!` },
        { role: "Chorus", text: `Ayyo ${topic}, neenu tumba funny-appa! Namma cartoon star haadidre full super-appa!` },
        { role: "Punchline", text: `Alarm haakiddu 6 AM-ge, eddiddu 11 AM-ge!` },
        { role: "Funny Ending", text: `Chappale hodi ellaru — idu namma Toon Tamasha blockbuster!` },
      ],
    }),
  },
  english: {
    label: "English",
    build: (topic) => ({
      title: `The ${topic} Comedy Ballad`,
      sections: [
        { role: "Funny Intro", text: `Ladies and gentlemen, grab your popcorn — tonight's tragedy is ${topic}!` },
        { role: "Relatable Situation", text: `I had five alarms set for ${topic}, and somehow slept straight through every single one!` },
        { role: "Catchy Verse", text: `My brain said 'stay focused and shine', my stomach replied 'order extra fries right now'!` },
        { role: "Chorus", text: `Oh ${topic}, why are you so dramatic! My cartoon face makes it purely cinematic!` },
        { role: "Punchline", text: `Even my phone battery gave up at 1% just watching me try!` },
        { role: "Funny Ending", text: `Drop the mic, hit replay, and let's laugh about ${topic} all day!` },
      ],
    }),
  },
  "hindi-kannada": {
    label: "Hindi-Kannada Mix",
    build: (topic) => ({
      title: `${topic} Masala Mix`,
      sections: [
        { role: "Funny Intro", text: `Swagat hai guru! Aaj Hindi-Kannada tadka lagake gaayenge on ${topic}!` },
        { role: "Relatable Situation", text: `Subah hostel mein ${topic} ka tension, aur canteen mein 'anna ondu vada kodi' mission!` },
        { role: "Catchy Verse", text: `Dost bola 'tension beda macha', aur khud chala gaya movie dekhne bina bataye!` },
        { role: "Chorus", text: `Balle balle macha, ${topic} super hit-u! Toon Tamasha stage pe full comedy beat-u!` },
        { role: "Punchline", text: `End mein sabne bola 'yaar tune toh kamaal kar diya guru'!` },
        { role: "Funny Ending", text: `Once more! Ek garam chai aur ek funny gaana on ${topic}!` },
      ],
    }),
  },
};

export function generateComedyLyrics({ topic, language = "hinglish" }) {
  const cleanTopic = (topic || "College Exams").trim().slice(0, 48) || "College Exams";
  const langKey = language.toLowerCase();
  const tpl = TEMPLATES[langKey] || TEMPLATES.hinglish;
  const generated = tpl.build(cleanTopic);

  // Convert sections into timed karaoke lines for instant stage performance
  const timedLines = generated.sections.map((sec, idx) => ({
    t: idx * 2.8,
    role: sec.role,
    text: `[${sec.role}] ${sec.text}`,
  }));

  return {
    title: generated.title,
    languageLabel: tpl.label,
    sourceBadge: "Offline Local Lyrics Template (Zero Paid AI)",
    sections: generated.sections,
    timedLines,
  };
}
