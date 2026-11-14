// English name -> katakana by sound, plus kana -> romaji.
// Pure functions, no DOM: usable from the browser and from Node tests.

// ------------------------------------------------------------ phoneme sets
const VOWELS = new Set(["AA", "AE", "AH", "AO", "AW", "AY", "EH", "ER", "EY", "IH", "IY", "OW", "OY", "UH", "UW"]);
const SHORT = new Set(["AE", "EH", "IH", "AA", "AH", "UH"]);
const LONG = new Set(["IY", "UW", "OW", "AO"]);
const isVowel = (ph) => !!ph && VOWELS.has(ph.p);

// consonant -> kana for vowels a i u e o
const CV = {
  "":  ["ア", "イ", "ウ", "エ", "オ"],
  K:   ["カ", "キ", "ク", "ケ", "コ"],
  G:   ["ガ", "ギ", "グ", "ゲ", "ゴ"],
  S:   ["サ", "シ", "ス", "セ", "ソ"],
  Z:   ["ザ", "ジ", "ズ", "ゼ", "ゾ"],
  TH:  ["サ", "シ", "ス", "セ", "ソ"],
  DH:  ["ザ", "ジ", "ズ", "ゼ", "ゾ"],
  T:   ["タ", "ティ", "トゥ", "テ", "ト"],
  D:   ["ダ", "ディ", "ドゥ", "デ", "ド"],
  N:   ["ナ", "ニ", "ヌ", "ネ", "ノ"],
  HH:  ["ハ", "ヒ", "フ", "ヘ", "ホ"],
  F:   ["ファ", "フィ", "フ", "フェ", "フォ"],
  B:   ["バ", "ビ", "ブ", "ベ", "ボ"],
  V:   ["バ", "ビ", "ブ", "ベ", "ボ"],
  P:   ["パ", "ピ", "プ", "ペ", "ポ"],
  M:   ["マ", "ミ", "ム", "メ", "モ"],
  Y:   ["ヤ", "イ", "ユ", "イェ", "ヨ"],
  R:   ["ラ", "リ", "ル", "レ", "ロ"],
  L:   ["ラ", "リ", "ル", "レ", "ロ"],
  W:   ["ワ", "ウィ", "ウ", "ウェ", "ウォ"],
  SH:  ["シャ", "シ", "シュ", "シェ", "ショ"],
  ZH:  ["ジャ", "ジ", "ジュ", "ジェ", "ジョ"],
  CH:  ["チャ", "チ", "チュ", "チェ", "チョ"],
  JH:  ["ジャ", "ジ", "ジュ", "ジェ", "ジョ"],
  NG:  ["ンガ", "ンギ", "ング", "ンゲ", "ンゴ"],
};
// consonant with no following vowel (end of word or inside a cluster)
const FINAL = {
  K: "ク", G: "グ", S: "ス", Z: "ズ", TH: "ス", DH: "ズ", T: "ト", D: "ド", N: "ン", HH: "",
  F: "フ", B: "ブ", V: "ブ", P: "プ", M: "ム", Y: "イ", R: "ル", L: "ル", W: "ウ",
  SH: "シュ", ZH: "ジュ", CH: "チ", JH: "ジ", NG: "ング",
};
// consonant + Y glide: i-row kana that takes a small ャュョェ
const PALATAL = { K: "キ", G: "ギ", N: "ニ", HH: "ヒ", B: "ビ", P: "ピ", M: "ミ", R: "リ", L: "リ",
  F: "フ", V: "ビ", TH: "シ", S: "シ", Z: "ジ", D: "ジ", T: "チ", SH: "シ", CH: "チ", JH: "ジ" };
const SMALL_Y = { a: "ャ", u: "ュ", o: "ョ", e: "ェ" };
const VIDX = { a: 0, i: 1, u: 2, e: 3, o: 4 };

// Japanese vowel for an ARPAbet vowel, using the spelling hint for schwas and "o" sounds.
function baseVowel(ph) {
  const h = ph.hint;
  switch (ph.p) {
    case "AA": return h === "o" ? "o" : "a";          // Tom, Scott, John -> o
    case "AE": return "a";
    case "AH": return ph.s === "0" && h ? h : "a";     // Nathan -> sa, Christopher -> to, Rachel -> che
    case "AO": return "o";
    case "AW": case "AY": return "a";
    case "EH": return "e";
    case "ER":
      if (ph.beforeVowel) return h || "a";             // Cameron: ka-me-ron
      return h === "o" && !ph.final ? "o" : "a";       // -ford -> fō, but Victor / Taylor -> tā
    case "EY": return "e";
    case "IH": return ph.s === "0" && (h === "e" || h === "a") ? h : "i";
    case "IY": return "i";
    case "OW": case "OY": return "o";
    case "UH": case "UW": return "u";
  }
  return "a";
}

function kanaFor(cons, v, glideY) {
  if (glideY && PALATAL[cons]) return PALATAL[cons] + (SMALL_Y[v] || "");
  if (glideY) cons = "Y";
  return (CV[cons] || CV[""])[VIDX[v]];
}

// Map spelling vowel groups onto vowel phonemes so schwas can borrow their letter.
export function vowelHints(spelling, phones) {
  const w = spelling.toLowerCase().replace(/[^a-z]/g, "");
  let groups = w.match(/[aeiou]+|y(?![aeiou])/g) || [];
  const nv = phones.filter(isVowel).length;
  if (groups.length === nv + 1 && /[^aeiou]e$/.test(w)) groups = groups.slice(0, -1);   // silent final e
  if (groups.length !== nv) return null;
  return groups.map((g) => {
    if (g.length === 1) return g === "y" ? "i" : g;
    if (g === "ou") return "a";
    if (g.includes("o")) return "o";
    return g[g.length - 1];
  });
}

// Parse "N EY1 TH AH0 N" -> [{p, s, hint}]
export function parsePhones(str) {
  return str.trim().split(/\s+/).map((t) => {
    const m = t.match(/^([A-Z]+)([012])?$/);
    return { p: m ? m[1] : t, s: m && m[2] ? m[2] : "" };
  });
}

const DOUBLE_SPELL = { K: /ck|cc|kk/, P: /pp/, T: /tt/, CH: /tch/ };

// Core engine: phoneme list (with optional .hint and .dbl) -> katakana string.
export function phonesToKatakana(P, spelling = "") {
  const out = [];
  const lower = spelling.toLowerCase();
  const push = (s) => {
    if (s === "ー" && (out.length === 0 || out[out.length - 1].endsWith("ー"))) return;
    out.push(s);
  };
  const restAllConsonants = (j) => P.slice(j).every((x) => !isVowel(x));

  // Emit the vowel at index i (onset consonant already decided). Returns index consumed up to.
  function vowel(i, cons, glideY, sokuon) {
    const ph = P[i];
    const next = P[i + 1];
    let v = baseVowel(ph);
    // stressed /ae/ after K or G is conventionally written kya / gya (Kathy, Cameron, Gavin)
    const kya = ph.p === "AE" && ph.s === "1" && (cons === "K" || cons === "G") && !glideY;
    let kana = kya ? PALATAL[cons] + "ャ" : kanaFor(cons, v, glideY);
    if (sokuon) kana = "ッ" + kana;
    push(kana);
    let consumed = i;

    // Post-vocalic R (not followed by a vowel): lengthen or add ア.
    const rCoda = next && next.p === "R" && !isVowel(P[i + 2]);
    if (ph.p === "ER") {
      if (isVowel(next)) return { consumed, onsetNext: "R" };        // Teresa: te-rī-sa
      push("ー");
      return { consumed };
    }
    if (ph.p === "AY") push("イ");
    else if (ph.p === "EY") push("イ");
    else if (ph.p === "OY") push("イ");
    else if (ph.p === "AW") {
      if (isVowel(next)) return { consumed, onsetNext: "W" };        // Howard: ha-wā-do
      push("ウ");
    }
    if (rCoda) {
      consumed = i + 1;
      if (["AA", "AH", "AO", "OW"].includes(ph.p) || (ph.p === "AE")) push("ー");
      else if (["AY", "EY", "OY"].includes(ph.p)) push("アー");
      else push("ア");                                                // Claire, Pierce, Moore
      return { consumed };
    }
    if (LONG.has(ph.p) && !isVowel(next)) push("ー");
    return { consumed };
  }

  P.forEach((ph, j) => {
    if (ph.p === "ER") { ph.beforeVowel = isVowel(P[j + 1]); ph.final = j === P.length - 1; }
  });
  let onsetOverride = null;
  for (let i = 0; i < P.length; i++) {
    const ph = P[i];
    if (isVowel(ph)) {
      const r = vowel(i, onsetOverride || "", false, false);
      onsetOverride = r.onsetNext || null;
      i = r.consumed;
      continue;
    }
    onsetOverride = null;
    const c = ph.p;
    const prev = P[i - 1];
    const next = P[i + 1];

    // consonant + vowel
    if (isVowel(next)) {
      const sokuon = !!(prev && SHORT.has(prev.p) && prev.s === "1" &&
        (ph.dbl || (DOUBLE_SPELL[c] && DOUBLE_SPELL[c].test(lower))));
      const r = vowel(i + 1, c, false, sokuon);
      onsetOverride = r.onsetNext || null;
      i = r.consumed;
      continue;
    }
    // consonant + Y + vowel  (Matthew -> shū, Hugh -> hyū)
    if (next && next.p === "Y" && isVowel(P[i + 2]) && c !== "Y") {
      const r = vowel(i + 2, c, true, false);
      onsetOverride = r.onsetNext || null;
      i = r.consumed;
      continue;
    }
    // consonant with no vowel after it
    let k = FINAL[c] ?? "";
    if (c === "M" && next && ["P", "B", "M"].includes(next.p)) k = "ン";     // Thompson
    if (c === "NG" && next && ["K", "G"].includes(next.p)) k = "ン";         // Frankie
    if (c === "N" && next && next.p === "Y") k = "ン";
    const sokuon = prev && SHORT.has(prev.p) && ["K", "P", "T", "D", "CH", "JH"].includes(c) &&
      restAllConsonants(i);                                                  // Jack, Matt, Max, Mitch
    if (sokuon) k = "ッ" + k;
    if (k) push(k);
  }
  return out.join("");
}

export function arpabetToKatakana(phoneStr, spelling = "") {
  const P = parsePhones(phoneStr);
  const hints = vowelHints(spelling, P);
  if (hints) {
    let vi = 0;
    for (const ph of P) if (isVowel(ph)) ph.hint = hints[vi++];
  }
  return phonesToKatakana(P, spelling);
}

// ------------------------------------------------------------ spelling fallback
// Very rough English letters -> ARPAbet-like phones, then the same engine.
const MAGIC_E = { a: ["EY", "a"], i: ["AY", "a"], o: ["OW", "o"], u: ["UW", "u"], e: ["IY", "i"] };
const RULES = [
  // [regex anchored at position, phones (vowels as "XX:hint"), consumes]
  [/^tch/, "CH"], [/^sch/, "SH"], [/^tion/, "SH AH:o N"], [/^sion/, "ZH AH:o N"],
  [/^ph/, "F"], [/^sh/, "SH"], [/^ch/, "CH"], [/^th/, "TH"], [/^ck/, "K!"], [/^qu/, "K W"],
  [/^wh/, "W"], [/^gh/, ""], [/^ng(?![aeiouy])/, "NG"], [/^x/, "K S"],
  [/^ee/, "IY"], [/^ea/, "IY"], [/^oo/, "UW"], [/^ou/, "AW"], [/^ow$/, "OW"], [/^ow/, "AW"],
  [/^(ai|ay)/, "EY"], [/^oa/, "OW"], [/^(au|aw)/, "AO"], [/^ie$/, "IY"], [/^ey$/, "IY"],
  [/^(oi|oy)/, "OY"], [/^ew/, "Y UW"],
  [/^(er|ir|ur|yr)(?![aeiouy])/, "ER:a"], [/^or(?![aeiouy])/, "ER:o"], [/^ar(?![aeiouy])/, "AA:a R"],
  [/^y$/, "IY"], [/^y(?=[aeiou])/, "Y"], [/^y/, "IH"],
  [/^a/, "AE"], [/^e/, "EH"], [/^i/, "IH"], [/^o/, "AA:o"], [/^u/, "AH:u"],
  [/^c(?=[eiy])/, "S"], [/^c/, "K"], [/^g(?=[eiy])/, "JH"], [/^g/, "G"], [/^j/, "JH"],
  [/^kn/, "N"], [/^wr/, "R"], [/^qu/, "K W"], [/^q/, "K"],
  [/^b/, "B"], [/^d/, "D"], [/^f/, "F"], [/^h/, "HH"], [/^k/, "K"], [/^l/, "L"], [/^m/, "M"],
  [/^n/, "N"], [/^p/, "P"], [/^r/, "R"], [/^s/, "S"], [/^t/, "T"], [/^v/, "V"], [/^w/, "W"], [/^z/, "Z"],
];

export function spellingToPhones(word) {
  let w = word.toLowerCase().replace(/[^a-z]/g, "");
  const P = [];
  let magic = null;
  const m = w.match(/([aeiou])([^aeiouwy]{1,2})e$/);
  if (m && w.length > 3 && !/(le|re)$/.test(w)) {
    magic = { at: w.length - m[0].length, vowel: m[1] };
    w = w.slice(0, -1);                                       // drop the silent e
  }
  let pos = 0;
  while (pos < w.length) {
    const rest = w.slice(pos);
    // doubled consonant: emit once, remember it for sokuon
    if (/^([bcdfgklmnprstvz])\1/.test(rest)) {
      const isStop = /^(tt|pp|kk|cc)/.test(rest);
      const single = rest[0];
      const rule = RULES.find(([re]) => re.test(single));
      rule[1].split(" ").filter(Boolean).forEach((t) => P.push({ p: t, s: "", dbl: isStop }));
      pos += 2;
      continue;
    }
    if (magic && pos === magic.at) {
      const [p, hint] = MAGIC_E[magic.vowel];
      P.push({ p, s: "", hint });
      pos += 1;
      continue;
    }
    const rule = RULES.find(([re]) => re.test(rest));
    const len = rest.match(rule[0])[0].length || 1;
    for (const t of rule[1].split(" ").filter(Boolean)) {
      const [p0, hint] = t.split(":");
      const dbl = p0.endsWith("!");
      P.push({ p: p0.replace("!", ""), s: "", hint, dbl });
    }
    pos += len;
  }
  // stress: first vowel gets primary stress, the rest are reduced
  let first = true;
  for (const ph of P) {
    if (!isVowel(ph)) continue;
    ph.s = first ? "1" : "0";
    if (first && ph.p === "AH") ph.hint = undefined;
    first = false;
  }
  return P;
}

export function spellingToKatakana(word) {
  return phonesToKatakana(spellingToPhones(word), word);
}

// ------------------------------------------------------------ kana -> romaji
const ROMA2 = {
  キャ: "kya", キュ: "kyu", キョ: "kyo", シャ: "sha", シュ: "shu", ショ: "sho", シェ: "she",
  チャ: "cha", チュ: "chu", チョ: "cho", チェ: "che", ニャ: "nya", ニュ: "nyu", ニョ: "nyo",
  ヒャ: "hya", ヒュ: "hyu", ヒョ: "hyo", ミャ: "mya", ミュ: "myu", ミョ: "myo",
  リャ: "rya", リュ: "ryu", リョ: "ryo", ギャ: "gya", ギュ: "gyu", ギョ: "gyo",
  ジャ: "ja", ジュ: "ju", ジョ: "jo", ジェ: "je", ビャ: "bya", ビュ: "byu", ビョ: "byo",
  ピャ: "pya", ピュ: "pyu", ピョ: "pyo", ティ: "ti", ディ: "di", トゥ: "tu", ドゥ: "du",
  テュ: "tyu", デュ: "dyu", ファ: "fa", フィ: "fi", フェ: "fe", フォ: "fo", フュ: "fyu",
  ウィ: "wi", ウェ: "we", ウォ: "wo", イェ: "ye", ヴァ: "va", ヴィ: "vi", ヴェ: "ve", ヴォ: "vo",
  ツァ: "tsa", ツィ: "tsi", ツェ: "tse", ツォ: "tso", スィ: "si", ズィ: "zi",
};
const ROMA1 = {
  ア: "a", イ: "i", ウ: "u", エ: "e", オ: "o", カ: "ka", キ: "ki", ク: "ku", ケ: "ke", コ: "ko",
  サ: "sa", シ: "shi", ス: "su", セ: "se", ソ: "so", タ: "ta", チ: "chi", ツ: "tsu", テ: "te", ト: "to",
  ナ: "na", ニ: "ni", ヌ: "nu", ネ: "ne", ノ: "no", ハ: "ha", ヒ: "hi", フ: "fu", ヘ: "he", ホ: "ho",
  マ: "ma", ミ: "mi", ム: "mu", メ: "me", モ: "mo", ヤ: "ya", ユ: "yu", ヨ: "yo",
  ラ: "ra", リ: "ri", ル: "ru", レ: "re", ロ: "ro", ワ: "wa", ヰ: "wi", ヱ: "we", ヲ: "o", ン: "n",
  ガ: "ga", ギ: "gi", グ: "gu", ゲ: "ge", ゴ: "go", ザ: "za", ジ: "ji", ズ: "zu", ゼ: "ze", ゾ: "zo",
  ダ: "da", ヂ: "ji", ヅ: "zu", デ: "de", ド: "do", バ: "ba", ビ: "bi", ブ: "bu", ベ: "be", ボ: "bo",
  パ: "pa", ピ: "pi", プ: "pu", ペ: "pe", ポ: "po", ヴ: "vu",
  ァ: "a", ィ: "i", ゥ: "u", ェ: "e", ォ: "o", ャ: "ya", ュ: "yu", ョ: "yo", ヮ: "wa", ヵ: "ka", ヶ: "ke",
  "・": " ", "／": "/", "/": "/", " ": " ", "　": " ",
};
const MACRON = { a: "ā", i: "ī", u: "ū", e: "ē", o: "ō" };

export function hiraToKata(s) {
  return s.replace(/[ぁ-ゖゝゞ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
}

// fromHiragana: native words spell long vowels with う/お etc. (とうきょう -> tōkyō)
export function toRomaji(input, { fromHiragana = false } = {}) {
  const s = hiraToKata(input);
  let out = "";
  let geminate = false;
  for (let i = 0; i < s.length; i++) {
    const two = s.slice(i, i + 2);
    let r;
    if (ROMA2[two]) { r = ROMA2[two]; i++; }
    else if (s[i] === "ッ") { geminate = true; continue; }
    else if (s[i] === "ー") {
      const last = out.slice(-1);
      if (MACRON[last]) out = out.slice(0, -1) + MACRON[last];
      continue;
    } else r = ROMA1[s[i]] ?? s[i];
    if (geminate) {
      if (/^ch/.test(r)) r = "t" + r;
      else if (/^[a-z]/.test(r) && !/^[aeiou]/.test(r)) r = r[0] + r;
      geminate = false;
    }
    if (out.endsWith("n") && s[i - (ROMA2[two] ? 1 : 0) - 1] === "ン" && /^[aeiouy]/.test(r)) out += "'";
    out += r;
  }
  if (fromHiragana) {
    out = out.replace(/ou/g, "ō").replace(/uu/g, "ū").replace(/oo/g, "ō").replace(/aa/g, "ā");
  }
  return out;
}

// ------------------------------------------------------------ names
export function splitName(name) {
  return name.trim().split(/[\s\-]+/).filter(Boolean);
}

// lookup(word) -> Promise<string|undefined> returning a CMUdict phone string
export async function nameToKatakana(name, lookup) {
  const parts = [];
  for (const raw of splitName(name)) {
    const word = raw.toLowerCase().replace(/[^a-z']/g, "").replace(/'s$/, "");
    if (!word) continue;
    const phones = await lookup(word);
    if (phones) parts.push({ word: raw, kana: arpabetToKatakana(phones, word), source: "cmudict", phones });
    else parts.push({ word: raw, kana: spellingToKatakana(word), source: "rules" });
  }
  return { kana: parts.map((p) => p.kana).join("・"), parts };
}
