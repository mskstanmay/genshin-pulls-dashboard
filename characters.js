/* Roster as of Version 7.2 (source: redbean.ai, 28 Nov 2026), plus two announced 7.3 characters.
 * Format: Name|Element|Rarity|Weapon|Region|Version */
(function () {
  const RAW = `
Albedo|Geo|5|Sword|Mondstadt|1.2
Amber|Pyro|4|Bow|Mondstadt|1.0
Barbara|Hydro|4|Catalyst|Mondstadt|1.0
Bennett|Pyro|4|Sword|Mondstadt|1.0
Dahlia|Hydro|4|Sword|Mondstadt|5.7
Diluc|Pyro|5|Claymore|Mondstadt|1.0
Diona|Cryo|4|Bow|Mondstadt|1.1
Durin|Pyro|5|Sword|Mondstadt|Luna III
Eula|Cryo|5|Claymore|Mondstadt|1.5
Fischl|Electro|4|Bow|Mondstadt|1.0
Jean|Anemo|5|Sword|Mondstadt|1.0
Kaeya|Cryo|4|Sword|Mondstadt|1.0
Klee|Pyro|5|Catalyst|Mondstadt|1.0
Lisa|Electro|4|Catalyst|Mondstadt|1.0
Lohen|Cryo|5|Polearm|Mondstadt|Luna VII
Mika|Cryo|4|Polearm|Mondstadt|3.5
Mona|Hydro|5|Catalyst|Mondstadt|1.0
Noelle|Geo|4|Claymore|Mondstadt|1.0
Prune|Anemo|4|Catalyst|Mondstadt|Luna VII
Razor|Electro|4|Claymore|Mondstadt|1.0
Rosaria|Cryo|4|Polearm|Mondstadt|1.4
Sucrose|Anemo|4|Catalyst|Mondstadt|1.0
Varka|Anemo|5|Claymore|Mondstadt|Luna V
Venti|Anemo|5|Bow|Mondstadt|1.0
Baizhu|Dendro|5|Catalyst|Liyue|3.6
Beidou|Electro|4|Claymore|Liyue|1.0
Chongyun|Cryo|4|Claymore|Liyue|1.0
Gaming|Pyro|4|Claymore|Liyue|4.4
Ganyu|Cryo|5|Bow|Liyue|1.2
Hu Tao|Pyro|5|Polearm|Liyue|1.3
Keqing|Electro|5|Sword|Liyue|1.0
Lan Yan|Anemo|4|Catalyst|Liyue|5.3
Ningguang|Geo|4|Catalyst|Liyue|1.0
Qiqi|Cryo|5|Sword|Liyue|1.0
Shenhe|Cryo|5|Polearm|Liyue|2.4
Xiangling|Pyro|4|Polearm|Liyue|1.0
Xianyun|Anemo|5|Catalyst|Liyue|4.4
Xiao|Anemo|5|Polearm|Liyue|1.3
Xingqiu|Hydro|4|Sword|Liyue|1.0
Xinyan|Pyro|4|Claymore|Liyue|1.1
Yanfei|Pyro|4|Catalyst|Liyue|1.5
Yaoyao|Dendro|4|Polearm|Liyue|3.4
Yelan|Hydro|5|Bow|Liyue|2.7
Yun Jin|Geo|4|Polearm|Liyue|2.4
Zhongli|Geo|5|Polearm|Liyue|1.1
Zibai|Geo|5|Sword|Liyue|Luna IV
Arataki Itto|Geo|5|Claymore|Inazuma|2.3
Chiori|Geo|5|Sword|Inazuma|4.5
Gorou|Geo|4|Bow|Inazuma|2.3
Kaedehara Kazuha|Anemo|5|Sword|Inazuma|1.6
Kamisato Ayaka|Cryo|5|Sword|Inazuma|2.0
Kamisato Ayato|Hydro|5|Sword|Inazuma|2.6
Kirara|Dendro|4|Sword|Inazuma|3.7
Kujou Sara|Electro|4|Bow|Inazuma|2.1
Kuki Shinobu|Electro|4|Sword|Inazuma|2.7
Raiden Shogun|Electro|5|Polearm|Inazuma|2.1
Sangonomiya Kokomi|Hydro|5|Catalyst|Inazuma|2.1
Sayu|Anemo|4|Claymore|Inazuma|2.0
Shikanoin Heizou|Anemo|4|Catalyst|Inazuma|2.8
Thoma|Pyro|4|Polearm|Inazuma|2.2
Yae Miko|Electro|5|Catalyst|Inazuma|2.5
Yoimiya|Pyro|5|Bow|Inazuma|2.0
Yumemizuki Mizuki|Anemo|5|Catalyst|Inazuma|5.4
Alhaitham|Dendro|5|Sword|Sumeru|3.4
Candace|Hydro|4|Polearm|Sumeru|3.1
Collei|Dendro|4|Bow|Sumeru|3.0
Cyno|Electro|5|Polearm|Sumeru|3.1
Dehya|Pyro|5|Claymore|Sumeru|3.5
Dori|Electro|4|Claymore|Sumeru|3.0
Faruzan|Anemo|4|Bow|Sumeru|3.3
Kaveh|Dendro|4|Claymore|Sumeru|3.6
Layla|Cryo|4|Sword|Sumeru|3.2
Nahida|Dendro|5|Catalyst|Sumeru|3.2
Nilou|Hydro|5|Sword|Sumeru|3.1
Sethos|Electro|4|Bow|Sumeru|4.7
Tighnari|Dendro|5|Bow|Sumeru|3.0
Wanderer|Anemo|5|Catalyst|Sumeru|3.3
Charlotte|Cryo|4|Catalyst|Fontaine|4.2
Chevreuse|Pyro|4|Polearm|Fontaine|4.3
Clorinde|Electro|5|Sword|Fontaine|4.7
Emilie|Dendro|5|Polearm|Fontaine|4.8
Escoffier|Cryo|5|Polearm|Fontaine|5.6
Freminet|Cryo|4|Claymore|Fontaine|4.0
Furina|Hydro|5|Sword|Fontaine|4.2
Lynette|Anemo|4|Sword|Fontaine|4.0
Lyney|Pyro|5|Bow|Fontaine|4.0
Navia|Geo|5|Claymore|Fontaine|4.3
Neuvillette|Hydro|5|Catalyst|Fontaine|4.1
Sigewinne|Hydro|5|Bow|Fontaine|4.7
Wriothesley|Cryo|5|Catalyst|Fontaine|4.1
Chasca|Anemo|5|Bow|Natlan|5.2
Citlali|Cryo|5|Catalyst|Natlan|5.3
Iansan|Electro|4|Polearm|Natlan|5.5
Ifa|Anemo|4|Catalyst|Natlan|5.6
Kachina|Geo|4|Polearm|Natlan|5.0
Kinich|Dendro|5|Claymore|Natlan|5.0
Mavuika|Pyro|5|Claymore|Natlan|5.3
Mualani|Hydro|5|Catalyst|Natlan|5.0
Ororon|Electro|4|Bow|Natlan|5.2
Varesa|Electro|5|Catalyst|Natlan|5.5
Xilonen|Geo|5|Sword|Natlan|5.1
Aino|Hydro|4|Claymore|Nod-Krai|Luna I
Columbina|Hydro|5|Catalyst|Nod-Krai|Luna IV
Flins|Electro|5|Polearm|Nod-Krai|Luna I
Illuga|Geo|4|Polearm|Nod-Krai|Luna IV
Ineffa|Electro|5|Polearm|Nod-Krai|5.8
Jahoda|Anemo|4|Bow|Nod-Krai|Luna III
Lauma|Dendro|5|Catalyst|Nod-Krai|Luna I
Linnea|Geo|5|Bow|Nod-Krai|Luna VI
Nefer|Dendro|5|Catalyst|Nod-Krai|Luna II
Alyosha|Electro|4|Polearm|Snezhnaya|7.0
Arlecchino|Pyro|5|Polearm|Snezhnaya|4.6
Mitya|Electro|5|Catalyst|Snezhnaya|7.2
Odette|Cryo|5|Sword|Snezhnaya|7.0
Sandrone|Cryo|5|Claymore|Snezhnaya|Luna VIII
Tartaglia|Hydro|5|Bow|Snezhnaya|1.1
Valeriy|Electro|4|Sword|Snezhnaya|7.2
Vesna|Anemo|5|Sword|Snezhnaya|7.1
Vodyanitsa|Hydro|5|Catalyst|Snezhnaya|7.1
Aloy|Cryo|5|Bow|Other|2.1
Nicole|Pyro|5|Catalyst|Other|Luna VII
Skirk|Cryo|5|Sword|Other|5.7
Traveler|Adaptive|5|Sword|Other|1.0
Wonderland Manekin|Adaptive|5|Sword|Other|Luna II
Anastasya|Cryo|5|?|Snezhnaya|7.3
Danica|Electro|5|?|Snezhnaya|7.3`;

  window.CHARACTERS = RAW.trim().split("\n").map(line => {
    const [name, element, rarity, weapon, region, version] = line.split("|");
    return { name, element, rarity: +rarity, weapon, region, version, upcoming: version === "7.3" };
  });

  /* Limited banners, in order. `endsAt` is the exact end (server time, Asia = UTC+8); the
   * countdowns use it, and a banner drops off the target list once it has passed.
   * A banner starts when the one before it ends. Dates and line-ups as of 18 Dec 2026. */
  window.BANNERS = [
    { label: "v7.2 Phase 2", endsAt: "2026-12-16T06:00:00+08:00", five: ["Linnea", "Zibai"] },
    { label: "v7.3 Phase 1", endsAt: "2027-01-05T17:59:00+08:00", five: ["Anastasya", "Danica"] },
    { label: "v7.3 Phase 2 (expected)", endsAt: "2027-01-26T14:59:00+08:00", five: ["Nicole", "Varka"] }
  ];

  /* 5-stars that mean you LOST the 50/50 when they show up on the limited banner */
  window.STANDARD_FIVES = ["Diluc", "Jean", "Keqing", "Mona", "Qiqi", "Tighnari", "Dehya", "Yumemizuki Mizuki"];
})();
