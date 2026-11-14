import React, { useState } from 'react';
import { useBackHandler } from '../hooks/useBackHandler';
import type { AppState } from '../types';
import { Icon } from '../components/Icons';
import { folderStyle, CornerBubble, FOLDER_TEXT_SHADOW } from '../components/folderCard';
import { Dhikr } from './Dhikr';

interface Props {
  state: AppState;
  onChangeState: (u: Partial<AppState>) => void;
  lang: 'en' | 'ar';
  onGoBack?: () => void;
}

export interface Dua {
  id: string;
  category: string;
  arCategory: string;
  title: string;
  arTitle: string;
  arabic: string;
  transliteration: string;
  translation: string;
  /** How many times to say it, when the Sunnah gives a number. */
  repeat?: number;
  /** Where it comes from (Quran / hadith collection and number). */
  ref?: string;
  /** Tasbih target when it differs from `repeat` (e.g. 33+33+33+1 = 100). */
  tasbih?: number;
}

export const DUAS: Dua[] = [
  {
    id: 'morning1', category: 'Morning', arCategory: 'الصباح', title: 'Waking Up', arTitle: 'عند الاستيقاظ',
    arabic: 'الْحَمْدُ لِلَّهِ الَّذِي أَحْيَانَا بَعْدَ مَا أَمَاتَنَا وَإِلَيْهِ النُّشُورُ',
    transliteration: "Alhamdu lillahi alladhi ahyana ba'da ma amatana wa ilayhi al-nushur",
    translation: 'All praise is for Allah who gave us life after having taken it from us and unto Him is the resurrection.',
  },
  {
    id: 'morning2', category: 'Morning', arCategory: 'الصباح', title: 'Morning Remembrance', arTitle: 'ذكر الصباح',
    arabic: 'أَصْبَحْنَا وَأَصْبَحَ الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ، لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ',
    transliteration: 'Asbahna wa asbahal mulku lillah, walhamdu lillah, la ilaha illAllah wahdahu la sharika lah',
    translation: 'We have entered the morning and with it all dominion belongs to Allah. All praise is for Allah. None has the right to be worshipped except Allah, alone, without any partner.',
  },
  {
    id: 'morning3', category: 'Morning', arCategory: 'الصباح', title: 'Sayyid al-Istighfar', arTitle: 'سيد الاستغفار',
    arabic: 'اللَّهُمَّ أَنْتَ رَبِّي لَا إِلَهَ إِلَّا أَنْتَ، خَلَقْتَنِي وَأَنَا عَبْدُكَ، وَأَنَا عَلَى عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ، أَعُوذُ بِكَ مِنْ شَرِّ مَا صَنَعْتُ، أَبُوءُ لَكَ بِنِعْمَتِكَ عَلَيَّ، وَأَبُوءُ لَكَ بِذَنْبِي فَاغْفِرْ لِي فَإِنَّهُ لَا يَغْفِرُ الذُّنُوبَ إِلَّا أَنْتَ',
    transliteration: "Allahumma anta rabbi la ilaha illa anta, khalaqtani wa ana 'abduk, wa ana 'ala 'ahdika wa wa'dika mastata'tu, a'udhu bika min sharri ma sana'tu, abu'u laka bini'matika 'alayya, wa abu'u laka bidhanbii faghfirli fa'innahu la yaghfiru al-dhunuba illa ant",
    translation: 'O Allah, You are my Lord. None has the right to be worshipped except You. You created me and I am Your servant, and I abide by Your covenant and promise as best I can. I seek refuge in You from the evil of what I have done. I acknowledge before You all the blessings You have bestowed upon me, and I confess to You all my sins. So I entreat You to forgive my sins, for nobody can forgive sins except You.',
  },
  {
    id: 'evening1', category: 'Evening', arCategory: 'المساء', title: 'Evening Remembrance', arTitle: 'ذكر المساء',
    arabic: 'أَمْسَيْنَا وَأَمْسَى الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ، لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ',
    transliteration: 'Amsayna wa amsal mulku lillah, walhamdu lillah, la ilaha illAllah wahdahu la sharika lah',
    translation: 'We have entered the evening and with it all dominion belongs to Allah. All praise is for Allah. None has the right to be worshipped except Allah, alone, without any partner.',
  },
  {
    id: 'evening2', category: 'Evening', arCategory: 'المساء', title: 'Protection at Night', arTitle: 'الحماية ليلاً',
    arabic: 'اللَّهُمَّ بِكَ أَمْسَيْنَا، وَبِكَ أَصْبَحْنَا، وَبِكَ نَحْيَا، وَبِكَ نَمُوتُ، وَإِلَيْكَ الْمَصِيرُ',
    transliteration: 'Allahumma bika amsayna, wa bika asbahna, wa bika nahya, wa bika namutu, wa ilayka al-masir',
    translation: 'O Allah, by You we have entered the evening, by You we have entered the morning, by You we live, by You we die, and to You is the final return.',
  },
  {
    id: 'meal1', category: 'Meals', arCategory: 'الطعام', title: 'Before Eating', arTitle: 'قبل الأكل',
    arabic: 'بِسْمِ اللَّهِ',
    transliteration: 'Bismillah',
    translation: 'In the name of Allah.',
  },
  {
    id: 'meal2', category: 'Meals', arCategory: 'الطعام', title: 'After Eating', arTitle: 'بعد الأكل',
    arabic: 'الْحَمْدُ لِلَّهِ الَّذِي أَطْعَمَنَا وَسَقَانَا وَجَعَلَنَا مِنَ الْمُسْلِمِينَ',
    transliteration: 'Alhamdu lillahi alladhi at\'amana wa saqana wa ja\'alana minal muslimin',
    translation: 'All praise is for Allah who fed us, gave us drink and made us Muslims.',
  },
  {
    id: 'sleep1', category: 'Sleep', arCategory: 'النوم', title: 'Before Sleeping', arTitle: 'قبل النوم',
    arabic: 'بِاسْمِكَ اللَّهُمَّ أَمُوتُ وَأَحْيَا',
    transliteration: 'Bismika Allahumma amutu wa ahya',
    translation: 'In Your name, O Allah, I die and I live.',
  },
  {
    id: 'sleep2', category: 'Sleep', arCategory: 'النوم', title: 'Waking from Bad Dream', arTitle: 'من الكابوس',
    arabic: 'أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّاتِ مِنْ غَضَبِهِ وَعِقَابِهِ وَشَرِّ عِبَادِهِ وَمِنْ هَمَزَاتِ الشَّيَاطِينِ وَأَنْ يَحْضُرُونِ',
    transliteration: "A'udhu bikalimati Allahi al-tammati min ghadabihi wa 'iqabihi wa sharri 'ibadihi wa min hamazati al-shayatini wa an yahduruni",
    translation: 'I seek refuge in the perfect words of Allah from His anger and punishment, and from the evil of His servants and from the whispers of the devils and from their presence.',
  },
  {
    id: 'travel1', category: 'Travel', arCategory: 'السفر', title: 'Starting a Journey', arTitle: 'بداية السفر',
    arabic: 'سُبْحَانَ الَّذِي سَخَّرَ لَنَا هَذَا وَمَا كُنَّا لَهُ مُقْرِنِينَ وَإِنَّا إِلَى رَبِّنَا لَمُنْقَلِبُونَ',
    transliteration: 'Subhanal ladhi sakhkhara lana hadha wa ma kunna lahu muqrinin wa inna ila rabbina lamunqalibun',
    translation: 'Glory be to the One Who has subjected this to us, and we could never have done it ourselves. And verily, to our Lord we will return.',
  },
  {
    id: 'travel2', category: 'Travel', arCategory: 'السفر', title: 'Entering a New Town', arTitle: 'دخول البلد',
    arabic: 'اللَّهُمَّ بَارِكْ لَنَا فِيهَا',
    transliteration: 'Allahumma barik lana fiha',
    translation: 'O Allah, bless us in it.',
  },
  {
    id: 'home1', category: 'Home', arCategory: 'البيت', title: 'Entering the Home', arTitle: 'دخول البيت',
    arabic: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ خَيْرَ الْمَوْلِجِ وَخَيْرَ الْمَخْرَجِ، بِسْمِ اللَّهِ وَلَجْنَا، وَبِسْمِ اللَّهِ خَرَجْنَا، وَعَلَى اللَّهِ رَبِّنَا تَوَكَّلْنَا',
    transliteration: "Allahumma inni as'aluka khayral mawlaji wa khayral makhraj, bismillahi walajna wa bismillahi kharajna wa 'ala Allahi rabbina tawakkalna",
    translation: 'O Allah, I ask You for the best entrance and the best exit. In the name of Allah we enter, and in the name of Allah we leave, and upon Allah our Lord we rely.',
  },
  {
    id: 'home2', category: 'Home', arCategory: 'البيت', title: 'Leaving the Home', arTitle: 'الخروج من البيت',
    arabic: 'بِسْمِ اللَّهِ، تَوَكَّلْتُ عَلَى اللَّهِ، وَلَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ',
    transliteration: "Bismillah, tawakkaltu 'alAllah, wa la hawla wa la quwwata illa billah",
    translation: 'In the name of Allah, I place my trust in Allah, and there is no might nor power except with Allah.',
  },
  {
    id: 'mosque1', category: 'Mosque', arCategory: 'المسجد', title: 'Entering the Mosque', arTitle: 'دخول المسجد',
    arabic: 'اللَّهُمَّ افْتَحْ لِي أَبْوَابَ رَحْمَتِكَ',
    transliteration: 'Allahumma iftah li abwaba rahmatik',
    translation: 'O Allah, open the gates of Your mercy for me.',
  },
  {
    id: 'mosque2', category: 'Mosque', arCategory: 'المسجد', title: 'Leaving the Mosque', arTitle: 'الخروج من المسجد',
    arabic: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ مِنْ فَضْلِكَ',
    transliteration: "Allahumma inni as'aluka min fadlik",
    translation: 'O Allah, I ask You from Your bounty.',
  },
  {
    id: 'general1', category: 'General', arCategory: 'عام', title: 'Protection from Evil', arTitle: 'الحماية من الشر',
    arabic: 'أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّاتِ مِنْ شَرِّ مَا خَلَقَ',
    transliteration: "A'udhu bikalimati Allahi al-tammati min sharri ma khalaq",
    translation: 'I seek refuge in the perfect words of Allah from the evil of what He has created.',
  },
  {
    id: 'general2', category: 'Hardship', arCategory: 'الكرب والهم', title: 'For Anxiety & Grief', arTitle: 'للهم والحزن',
    arabic: 'اللَّهُمَّ إِنِّي أَعُوذُ بِكَ مِنَ الْهَمِّ وَالْحَزَنِ، وَالْعَجْزِ وَالْكَسَلِ، وَالْجُبْنِ وَالْبُخْلِ، وَضَلَعِ الدَّيْنِ وَغَلَبَةِ الرِّجَالِ',
    transliteration: "Allahumma inni a'udhu bika minal hammi wal hazan, wal 'ajzi wal kasal, wal jubni wal bukhl, wa dala'id dayn wa ghalabatir rijal",
    translation: 'O Allah, I seek refuge in You from anxiety and sorrow, weakness and laziness, miserliness and cowardice, the burden of debts and from being overpowered by men.',
  },
  {
    id: 'general3', category: 'General', arCategory: 'عام', title: 'Dua for Parents', arTitle: 'دعاء للوالدين',
    arabic: 'رَّبِّ ارْحَمْهُمَا كَمَا رَبَّيَانِي صَغِيرًا',
    transliteration: "Rabbi irhamhuma kama rabbayani saghira",
    translation: 'My Lord, have mercy on them both, as they raised me when I was small.',
  },
  {
    id: 'general4', category: 'General', arCategory: 'عام', title: 'Dua for Guidance', arTitle: 'دعاء الهداية',
    arabic: 'اللَّهُمَّ اهْدِنِي فِيمَنْ هَدَيْتَ، وَعَافِنِي فِيمَنْ عَافَيْتَ، وَتَوَلَّنِي فِيمَنْ تَوَلَّيْتَ',
    transliteration: "Allahummah-dini fiman hadayt, wa 'afini fiman 'afayt, wa tawallani fiman tawallayt",
    translation: 'O Allah, guide me along with those whom You have guided, pardon me along with those whom You have pardoned, and be an ally to me along with those whom You are an ally to.',
  },
  // ── Morning & evening ─────────────────────────────────────────────────────
  {
    id: 'morning4', category: 'Morning', arCategory: 'الصباح', title: 'By You we enter the morning', arTitle: 'اللهم بك أصبحنا',
    arabic: 'اللَّهُمَّ بِكَ أَصْبَحْنَا، وَبِكَ أَمْسَيْنَا، وَبِكَ نَحْيَا، وَبِكَ نَمُوتُ، وَإِلَيْكَ النُّشُورُ',
    transliteration: 'Allahumma bika asbahna, wa bika amsayna, wa bika nahya, wa bika namutu, wa ilaykan-nushur',
    translation: 'O Allah, by You we enter the morning and by You we enter the evening, by You we live and by You we die, and to You is the resurrection.',
    ref: 'Tirmidhi 3391',
  },
  {
    id: 'morning5', category: 'Morning', arCategory: 'الصباح', title: 'Protection from all harm', arTitle: 'بسم الله الذي لا يضر', repeat: 3,
    arabic: 'بِسْمِ اللَّهِ الَّذِي لَا يَضُرُّ مَعَ اسْمِهِ شَيْءٌ فِي الْأَرْضِ وَلَا فِي السَّمَاءِ وَهُوَ السَّمِيعُ الْعَلِيمُ',
    transliteration: "Bismillahil-ladhi la yadurru ma'as-mihi shay'un fil-ardi wa la fis-sama'i wa huwas-sami'ul-'alim",
    translation: 'In the name of Allah, with whose name nothing on earth or in heaven can cause harm, and He is the All-Hearing, the All-Knowing.',
    ref: 'Abu Dawud 5088 · Tirmidhi 3388',
  },
  {
    id: 'morning6', category: 'Morning', arCategory: 'الصباح', title: 'Pleased with Allah as my Lord', arTitle: 'رضيت بالله ربًا', repeat: 3,
    arabic: 'رَضِيتُ بِاللَّهِ رَبًّا، وَبِالْإِسْلَامِ دِينًا، وَبِمُحَمَّدٍ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ نَبِيًّا',
    transliteration: "Raditu billahi rabba, wa bil-islami dina, wa bi-Muhammadin sallallahu 'alayhi wa sallama nabiyya",
    translation: 'I am pleased with Allah as my Lord, with Islam as my religion, and with Muhammad ﷺ as my Prophet.',
    ref: 'Abu Dawud 5072',
  },
  {
    id: 'morning7', category: 'Morning', arCategory: 'الصباح', title: 'Allah is sufficient for me', arTitle: 'حسبي الله', repeat: 7,
    arabic: 'حَسْبِيَ اللَّهُ لَا إِلَهَ إِلَّا هُوَ، عَلَيْهِ تَوَكَّلْتُ، وَهُوَ رَبُّ الْعَرْشِ الْعَظِيمِ',
    transliteration: "Hasbiyallahu la ilaha illa huwa, 'alayhi tawakkaltu, wa huwa rabbul-'arshil-'azim",
    translation: 'Allah is sufficient for me; there is no deity except Him. In Him I put my trust, and He is the Lord of the Mighty Throne.',
    ref: 'Abu Dawud 5081',
  },
  {
    id: 'evening3', category: 'Evening', arCategory: 'المساء', title: 'Protection from all harm', arTitle: 'بسم الله الذي لا يضر', repeat: 3,
    arabic: 'بِسْمِ اللَّهِ الَّذِي لَا يَضُرُّ مَعَ اسْمِهِ شَيْءٌ فِي الْأَرْضِ وَلَا فِي السَّمَاءِ وَهُوَ السَّمِيعُ الْعَلِيمُ',
    transliteration: "Bismillahil-ladhi la yadurru ma'as-mihi shay'un fil-ardi wa la fis-sama'i wa huwas-sami'ul-'alim",
    translation: 'In the name of Allah, with whose name nothing on earth or in heaven can cause harm, and He is the All-Hearing, the All-Knowing.',
    ref: 'Abu Dawud 5088 · Tirmidhi 3388',
  },
  {
    id: 'evening4', category: 'Evening', arCategory: 'المساء', title: 'Pleased with Allah as my Lord', arTitle: 'رضيت بالله ربًا', repeat: 3,
    arabic: 'رَضِيتُ بِاللَّهِ رَبًّا، وَبِالْإِسْلَامِ دِينًا، وَبِمُحَمَّدٍ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ نَبِيًّا',
    transliteration: "Raditu billahi rabba, wa bil-islami dina, wa bi-Muhammadin sallallahu 'alayhi wa sallama nabiyya",
    translation: 'I am pleased with Allah as my Lord, with Islam as my religion, and with Muhammad ﷺ as my Prophet.',
    ref: 'Abu Dawud 5072',
  },
  // ── After salah ───────────────────────────────────────────────────────────
  {
    id: 'salah1', tasbih: 3, category: 'After Salah', arCategory: 'بعد الصلاة', title: 'Right after the salam', arTitle: 'بعد السلام مباشرة',
    arabic: 'أَسْتَغْفِرُ اللَّهَ (٣) — اللَّهُمَّ أَنْتَ السَّلَامُ، وَمِنْكَ السَّلَامُ، تَبَارَكْتَ يَا ذَا الْجَلَالِ وَالْإِكْرَامِ',
    transliteration: 'Astaghfirullah (3 times). Allahumma antas-salam, wa minkas-salam, tabarakta ya dhal-jalali wal-ikram',
    translation: 'I seek Allah’s forgiveness (three times). O Allah, You are Peace and from You comes peace. Blessed are You, O Owner of majesty and honour.',
    ref: 'Muslim 591',
  },
  {
    id: 'salah2', tasbih: 100, category: 'After Salah', arCategory: 'بعد الصلاة', title: 'Tasbih after salah', arTitle: 'التسبيح بعد الصلاة',
    arabic: 'سُبْحَانَ اللَّهِ (٣٣)، الْحَمْدُ لِلَّهِ (٣٣)، اللَّهُ أَكْبَرُ (٣٣)، لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ، وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ',
    transliteration: "SubhanAllah (33), Alhamdulillah (33), Allahu akbar (33), then: La ilaha illAllahu wahdahu la sharika lah, lahul-mulku wa lahul-hamd, wa huwa 'ala kulli shay'in qadir",
    translation: 'Glory be to Allah (33), praise be to Allah (33), Allah is the Greatest (33); then: none has the right to be worshipped but Allah alone, without partner. His is the dominion and His is the praise, and He is over all things capable.',
    ref: 'Muslim 597',
  },
  {
    id: 'salah3', category: 'After Salah', arCategory: 'بعد الصلاة', title: 'Ayat al-Kursi', arTitle: 'آية الكرسي',
    arabic: 'اللَّهُ لَا إِلَهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ ۚ لَا تَأْخُذُهُ سِنَةٌ وَلَا نَوْمٌ ۚ لَهُ مَا فِي السَّمَاوَاتِ وَمَا فِي الْأَرْضِ ۗ مَنْ ذَا الَّذِي يَشْفَعُ عِنْدَهُ إِلَّا بِإِذْنِهِ ۚ يَعْلَمُ مَا بَيْنَ أَيْدِيهِمْ وَمَا خَلْفَهُمْ ۖ وَلَا يُحِيطُونَ بِشَيْءٍ مِنْ عِلْمِهِ إِلَّا بِمَا شَاءَ ۚ وَسِعَ كُرْسِيُّهُ السَّمَاوَاتِ وَالْأَرْضَ ۖ وَلَا يَئُودُهُ حِفْظُهُمَا ۚ وَهُوَ الْعَلِيُّ الْعَظِيمُ',
    transliteration: "Allahu la ilaha illa huwal-hayyul-qayyum, la ta'khudhuhu sinatun wa la nawm, lahu ma fis-samawati wa ma fil-ard, man dhal-ladhi yashfa'u 'indahu illa bi-idhnih, ya'lamu ma bayna aydihim wa ma khalfahum, wa la yuhituna bi-shay'im-min 'ilmihi illa bima sha', wasi'a kursiyyuhus-samawati wal-ard, wa la ya'uduhu hifzuhuma, wa huwal-'aliyyul-'azim",
    translation: 'Allah — there is no deity except Him, the Ever-Living, the Sustainer of existence. Neither drowsiness overtakes Him nor sleep. To Him belongs whatever is in the heavens and whatever is on the earth. Who is it that can intercede with Him except by His permission? He knows what is before them and what will be after them, and they encompass nothing of His knowledge except what He wills. His Kursi extends over the heavens and the earth, and their preservation tires Him not. And He is the Most High, the Most Great.',
    ref: 'Al-Baqarah 2:255 · An-Nasa’i, as-Sunan al-Kubra 9848',
  },
  {
    id: 'salah4', category: 'After Salah', arCategory: 'بعد الصلاة', title: 'Help me to remember You', arTitle: 'أعني على ذكرك',
    arabic: 'اللَّهُمَّ أَعِنِّي عَلَى ذِكْرِكَ، وَشُكْرِكَ، وَحُسْنِ عِبَادَتِكَ',
    transliteration: "Allahumma a'inni 'ala dhikrika, wa shukrika, wa husni 'ibadatik",
    translation: 'O Allah, help me to remember You, to thank You, and to worship You well.',
    ref: 'Abu Dawud 1522',
  },
  // ── Dhikr: tasbih, istighfar, salawat ─────────────────────────────────────
  {
    id: 'dhikr1', category: 'Dhikr', arCategory: 'التسبيح والاستغفار', title: 'SubhanAllahi wa bihamdihi', arTitle: 'سبحان الله وبحمده', repeat: 100,
    arabic: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ',
    transliteration: 'SubhanAllahi wa bihamdihi',
    translation: 'Glory be to Allah and praise be to Him. Whoever says it 100 times a day has his sins wiped away, even if they are like the foam of the sea.',
    ref: 'Bukhari 6405',
  },
  {
    id: 'dhikr2', category: 'Dhikr', arCategory: 'التسبيح والاستغفار', title: 'Two words heavy on the Scale', arTitle: 'كلمتان ثقيلتان في الميزان',
    arabic: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، سُبْحَانَ اللَّهِ الْعَظِيمِ',
    transliteration: "SubhanAllahi wa bihamdihi, SubhanAllahil-'azim",
    translation: 'Glory be to Allah and praise be to Him; glory be to Allah, the Most Great. Two words light on the tongue, heavy on the Scale, beloved to the Most Merciful.',
    ref: 'Bukhari 6406',
  },
  {
    id: 'dhikr3', category: 'Dhikr', arCategory: 'التسبيح والاستغفار', title: 'A treasure of Paradise', arTitle: 'كنز من كنوز الجنة',
    arabic: 'لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ',
    transliteration: 'La hawla wa la quwwata illa billah',
    translation: 'There is no might nor power except with Allah. It is one of the treasures of Paradise.',
    ref: 'Bukhari 6384',
  },
  {
    id: 'dhikr4', category: 'Dhikr', arCategory: 'التسبيح والاستغفار', title: 'Istighfar', arTitle: 'الاستغفار',
    arabic: 'أَسْتَغْفِرُ اللَّهَ وَأَتُوبُ إِلَيْهِ',
    transliteration: 'Astaghfirullaha wa atubu ilayh',
    translation: 'I seek Allah’s forgiveness and turn to Him in repentance. The Prophet ﷺ said it more than seventy times a day.',
    ref: 'Bukhari 6307',
  },
  {
    id: 'dhikr5', category: 'Dhikr', arCategory: 'التسبيح والاستغفار', title: 'La ilaha illAllah (100×)', arTitle: 'لا إله إلا الله وحده', repeat: 100,
    arabic: 'لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ، وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ',
    transliteration: "La ilaha illAllahu wahdahu la sharika lah, lahul-mulku wa lahul-hamd, wa huwa 'ala kulli shay'in qadir",
    translation: 'None has the right to be worshipped but Allah alone, without partner. His is the dominion and His is the praise, and He is over all things capable. Said 100 times a day, it is like freeing ten slaves, and it is a protection from Shaytan that day.',
    ref: 'Bukhari 3293',
  },
  {
    id: 'dhikr6', category: 'Dhikr', arCategory: 'التسبيح والاستغفار', title: 'Salawat on the Prophet ﷺ', arTitle: 'الصلاة الإبراهيمية',
    arabic: 'اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ وَعَلَى آلِ مُحَمَّدٍ، كَمَا صَلَّيْتَ عَلَى إِبْرَاهِيمَ وَعَلَى آلِ إِبْرَاهِيمَ، إِنَّكَ حَمِيدٌ مَجِيدٌ، اللَّهُمَّ بَارِكْ عَلَى مُحَمَّدٍ وَعَلَى آلِ مُحَمَّدٍ، كَمَا بَارَكْتَ عَلَى إِبْرَاهِيمَ وَعَلَى آلِ إِبْرَاهِيمَ، إِنَّكَ حَمِيدٌ مَجِيدٌ',
    transliteration: "Allahumma salli 'ala Muhammadin wa 'ala ali Muhammad, kama sallayta 'ala Ibrahima wa 'ala ali Ibrahim, innaka hamidun majid. Allahumma barik 'ala Muhammadin wa 'ala ali Muhammad, kama barakta 'ala Ibrahima wa 'ala ali Ibrahim, innaka hamidun majid",
    translation: 'O Allah, send prayers upon Muhammad and the family of Muhammad, as You sent prayers upon Ibrahim and the family of Ibrahim; You are Praiseworthy, Glorious. O Allah, bless Muhammad and the family of Muhammad, as You blessed Ibrahim and the family of Ibrahim; You are Praiseworthy, Glorious.',
    ref: 'Bukhari 3370',
  },
  // ── Sleep ─────────────────────────────────────────────────────────────────
  {
    id: 'sleep3', category: 'Sleep', arCategory: 'النوم', title: 'Ayat al-Kursi before sleep', arTitle: 'آية الكرسي قبل النوم',
    arabic: 'اللَّهُ لَا إِلَهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ ۚ لَا تَأْخُذُهُ سِنَةٌ وَلَا نَوْمٌ ۚ لَهُ مَا فِي السَّمَاوَاتِ وَمَا فِي الْأَرْضِ ۗ مَنْ ذَا الَّذِي يَشْفَعُ عِنْدَهُ إِلَّا بِإِذْنِهِ ۚ يَعْلَمُ مَا بَيْنَ أَيْدِيهِمْ وَمَا خَلْفَهُمْ ۖ وَلَا يُحِيطُونَ بِشَيْءٍ مِنْ عِلْمِهِ إِلَّا بِمَا شَاءَ ۚ وَسِعَ كُرْسِيُّهُ السَّمَاوَاتِ وَالْأَرْضَ ۖ وَلَا يَئُودُهُ حِفْظُهُمَا ۚ وَهُوَ الْعَلِيُّ الْعَظِيمُ',
    transliteration: "Allahu la ilaha illa huwal-hayyul-qayyum, la ta'khudhuhu sinatun wa la nawm, lahu ma fis-samawati wa ma fil-ard, man dhal-ladhi yashfa'u 'indahu illa bi-idhnih, ya'lamu ma bayna aydihim wa ma khalfahum, wa la yuhituna bi-shay'im-min 'ilmihi illa bima sha', wasi'a kursiyyuhus-samawati wal-ard, wa la ya'uduhu hifzuhuma, wa huwal-'aliyyul-'azim",
    translation: 'Whoever recites it when going to bed has a guardian from Allah through the night, and no devil comes near him until morning.',
    ref: 'Bukhari 2311',
  },
  {
    id: 'sleep4', category: 'Sleep', arCategory: 'النوم', title: 'Protect me on the Day of Resurrection', arTitle: 'اللهم قني عذابك', repeat: 3,
    arabic: 'اللَّهُمَّ قِنِي عَذَابَكَ يَوْمَ تَبْعَثُ عِبَادَكَ',
    transliteration: "Allahumma qini 'adhabaka yawma tab'athu 'ibadak",
    translation: 'O Allah, protect me from Your punishment on the Day You resurrect Your servants.',
    ref: 'Abu Dawud 5045',
  },
  {
    id: 'sleep5', tasbih: 100, category: 'Sleep', arCategory: 'النوم', title: 'Tasbih before sleep', arTitle: 'التسبيح قبل النوم',
    arabic: 'سُبْحَانَ اللَّهِ (٣٣)، الْحَمْدُ لِلَّهِ (٣٣)، اللَّهُ أَكْبَرُ (٣٤)',
    transliteration: 'SubhanAllah (33), Alhamdulillah (33), Allahu akbar (34)',
    translation: 'Glory be to Allah (33), praise be to Allah (33), Allah is the Greatest (34). The Prophet ﷺ told Ali and Fatimah it is better for them than a servant.',
    ref: 'Bukhari 3705 · Muslim 2727',
  },
  {
    id: 'sleep6', category: 'Sleep', arCategory: 'النوم', title: 'Last two verses of al-Baqarah', arTitle: 'خواتيم سورة البقرة',
    arabic: 'آمَنَ الرَّسُولُ بِمَا أُنْزِلَ إِلَيْهِ مِنْ رَبِّهِ وَالْمُؤْمِنُونَ ۚ كُلٌّ آمَنَ بِاللَّهِ وَمَلَائِكَتِهِ وَكُتُبِهِ وَرُسُلِهِ لَا نُفَرِّقُ بَيْنَ أَحَدٍ مِنْ رُسُلِهِ ۚ وَقَالُوا سَمِعْنَا وَأَطَعْنَا ۖ غُفْرَانَكَ رَبَّنَا وَإِلَيْكَ الْمَصِيرُ ۝ لَا يُكَلِّفُ اللَّهُ نَفْسًا إِلَّا وُسْعَهَا ۚ لَهَا مَا كَسَبَتْ وَعَلَيْهَا مَا اكْتَسَبَتْ ۗ رَبَّنَا لَا تُؤَاخِذْنَا إِنْ نَسِينَا أَوْ أَخْطَأْنَا ۚ رَبَّنَا وَلَا تَحْمِلْ عَلَيْنَا إِصْرًا كَمَا حَمَلْتَهُ عَلَى الَّذِينَ مِنْ قَبْلِنَا ۚ رَبَّنَا وَلَا تُحَمِّلْنَا مَا لَا طَاقَةَ لَنَا بِهِ ۖ وَاعْفُ عَنَّا وَاغْفِرْ لَنَا وَارْحَمْنَا ۚ أَنْتَ مَوْلَانَا فَانْصُرْنَا عَلَى الْقَوْمِ الْكَافِرِينَ',
    transliteration: "Amanar-rasulu bima unzila ilayhi mir-rabbihi wal-mu'minun, kullun amana billahi wa mala'ikatihi wa kutubihi wa rusulih, la nufarriqu bayna ahadim-mir-rusulih, wa qalu sami'na wa ata'na, ghufranaka rabbana wa ilaykal-masir. La yukallifullahu nafsan illa wus'aha, laha ma kasabat wa 'alayha mak-tasabat, rabbana la tu'akhidhna in nasina aw akhta'na, rabbana wa la tahmil 'alayna isran kama hamaltahu 'alal-ladhina min qablina, rabbana wa la tuhammilna ma la taqata lana bih, wa'fu 'anna waghfir lana warhamna, anta mawlana fansurna 'alal-qawmil-kafirin",
    translation: 'The Messenger has believed in what was revealed to him from his Lord, and so have the believers. All of them have believed in Allah, His angels, His books and His messengers: "We make no distinction between any of His messengers." And they say: "We hear and we obey. Your forgiveness, our Lord; to You is the final return." Allah does not burden a soul beyond its capacity… Our Lord, do not take us to task if we forget or err… pardon us, forgive us and have mercy on us. You are our Protector, so give us victory over the disbelieving people. Whoever recites these two verses at night, they will suffice him.',
    ref: 'Al-Baqarah 2:285–286 · Bukhari 5009',
  },
  // ── Wudu ──────────────────────────────────────────────────────────────────
  {
    id: 'wudu1', category: 'Wudu', arCategory: 'الوضوء', title: 'Before wudu', arTitle: 'قبل الوضوء',
    arabic: 'بِسْمِ اللَّهِ',
    transliteration: 'Bismillah',
    translation: 'In the name of Allah.',
    ref: 'Abu Dawud 101',
  },
  {
    id: 'wudu2', category: 'Wudu', arCategory: 'الوضوء', title: 'After wudu', arTitle: 'بعد الوضوء',
    arabic: 'أَشْهَدُ أَنْ لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، وَأَشْهَدُ أَنَّ مُحَمَّدًا عَبْدُهُ وَرَسُولُهُ',
    transliteration: "Ashhadu an la ilaha illAllahu wahdahu la sharika lah, wa ashhadu anna Muhammadan 'abduhu wa rasuluh",
    translation: 'I bear witness that none has the right to be worshipped but Allah alone, without partner, and I bear witness that Muhammad is His servant and Messenger. The eight gates of Paradise are opened for whoever says it.',
    ref: 'Muslim 234',
  },
  {
    id: 'wudu3', category: 'Wudu', arCategory: 'الوضوء', title: 'Make me of those who repent', arTitle: 'اجعلني من التوابين',
    arabic: 'اللَّهُمَّ اجْعَلْنِي مِنَ التَّوَّابِينَ، وَاجْعَلْنِي مِنَ الْمُتَطَهِّرِينَ',
    transliteration: "Allahummaj-'alni minat-tawwabin, waj-'alni minal-mutatahhirin",
    translation: 'O Allah, make me among those who repent, and make me among those who purify themselves.',
    ref: 'Tirmidhi 55',
  },
  // ── Restroom ──────────────────────────────────────────────────────────────
  {
    id: 'rest1', category: 'Restroom', arCategory: 'الخلاء', title: 'Entering the restroom', arTitle: 'دخول الخلاء',
    arabic: 'بِسْمِ اللَّهِ، اللَّهُمَّ إِنِّي أَعُوذُ بِكَ مِنَ الْخُبُثِ وَالْخَبَائِثِ',
    transliteration: "Bismillah. Allahumma inni a'udhu bika minal-khubuthi wal-khaba'ith",
    translation: 'In the name of Allah. O Allah, I seek refuge with You from the male and female devils.',
    ref: 'Bukhari 142 · Muslim 375',
  },
  {
    id: 'rest2', category: 'Restroom', arCategory: 'الخلاء', title: 'Leaving the restroom', arTitle: 'الخروج من الخلاء',
    arabic: 'غُفْرَانَكَ',
    transliteration: 'Ghufranak',
    translation: 'I seek Your forgiveness.',
    ref: 'Abu Dawud 30 · Tirmidhi 7',
  },
  // ── Clothes ───────────────────────────────────────────────────────────────
  {
    id: 'cloth1', category: 'Clothes', arCategory: 'اللباس', title: 'Getting dressed', arTitle: 'عند لبس الثوب',
    arabic: 'الْحَمْدُ لِلَّهِ الَّذِي كَسَانِي هَذَا الثَّوْبَ وَرَزَقَنِيهِ مِنْ غَيْرِ حَوْلٍ مِنِّي وَلَا قُوَّةٍ',
    transliteration: "Alhamdu lillahil-ladhi kasani hadhath-thawba wa razaqanihi min ghayri hawlin minni wa la quwwah",
    translation: 'All praise is for Allah who clothed me with this garment and provided it for me, without any might or power from me.',
    ref: 'Abu Dawud 4023',
  },
  {
    id: 'cloth2', category: 'Clothes', arCategory: 'اللباس', title: 'Wearing something new', arTitle: 'لبس الثوب الجديد',
    arabic: 'اللَّهُمَّ لَكَ الْحَمْدُ أَنْتَ كَسَوْتَنِيهِ، أَسْأَلُكَ مِنْ خَيْرِهِ وَخَيْرِ مَا صُنِعَ لَهُ، وَأَعُوذُ بِكَ مِنْ شَرِّهِ وَشَرِّ مَا صُنِعَ لَهُ',
    transliteration: "Allahumma lakal-hamdu anta kasawtanihi, as'aluka min khayrihi wa khayri ma suni'a lah, wa a'udhu bika min sharrihi wa sharri ma suni'a lah",
    translation: 'O Allah, praise is Yours; You have clothed me with it. I ask You for its good and the good of what it was made for, and I seek refuge in You from its evil and the evil of what it was made for.',
    ref: 'Abu Dawud 4020 · Tirmidhi 1767',
  },
  // ── Rain & wind ───────────────────────────────────────────────────────────
  {
    id: 'rain1', category: 'Rain', arCategory: 'المطر والريح', title: 'When it rains', arTitle: 'عند نزول المطر',
    arabic: 'اللَّهُمَّ صَيِّبًا نَافِعًا',
    transliteration: "Allahumma sayyiban nafi'a",
    translation: 'O Allah, make it a beneficial rain.',
    ref: 'Bukhari 1032',
  },
  {
    id: 'rain2', category: 'Rain', arCategory: 'المطر والريح', title: 'After the rain', arTitle: 'بعد المطر',
    arabic: 'مُطِرْنَا بِفَضْلِ اللَّهِ وَرَحْمَتِهِ',
    transliteration: 'Mutirna bi-fadlillahi wa rahmatih',
    translation: 'We have been given rain by the grace and mercy of Allah.',
    ref: 'Bukhari 846',
  },
  {
    id: 'rain3', category: 'Rain', arCategory: 'المطر والريح', title: 'When the wind blows', arTitle: 'عند هبوب الريح',
    arabic: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ خَيْرَهَا، وَأَعُوذُ بِكَ مِنْ شَرِّهَا',
    transliteration: "Allahumma inni as'aluka khayraha, wa a'udhu bika min sharriha",
    translation: 'O Allah, I ask You for its good, and I seek refuge in You from its evil.',
    ref: 'Abu Dawud 5097',
  },
  // ── Hardship & distress ───────────────────────────────────────────────────
  {
    id: 'hard1', category: 'Hardship', arCategory: 'الكرب والهم', title: 'Dua of Yunus (AS)', arTitle: 'دعاء ذي النون',
    arabic: 'لَا إِلَهَ إِلَّا أَنْتَ سُبْحَانَكَ إِنِّي كُنْتُ مِنَ الظَّالِمِينَ',
    transliteration: 'La ilaha illa anta subhanaka inni kuntu minaz-zalimin',
    translation: 'There is no deity except You; exalted are You. Indeed, I have been of the wrongdoers. No Muslim calls on Allah with it for anything except that He answers him.',
    ref: 'Al-Anbiya 21:87 · Tirmidhi 3505',
  },
  {
    id: 'hard2', category: 'Hardship', arCategory: 'الكرب والهم', title: 'Allah is sufficient for us', arTitle: 'حسبنا الله ونعم الوكيل',
    arabic: 'حَسْبُنَا اللَّهُ وَنِعْمَ الْوَكِيلُ',
    transliteration: "Hasbunallahu wa ni'mal-wakil",
    translation: 'Allah is sufficient for us, and He is the best Disposer of affairs. Ibrahim said it when thrown into the fire.',
    ref: 'Aal Imran 3:173 · Bukhari 4563',
  },
  {
    id: 'hard3', category: 'Hardship', arCategory: 'الكرب والهم', title: 'In times of distress', arTitle: 'دعاء الكرب',
    arabic: 'لَا إِلَهَ إِلَّا اللَّهُ الْعَظِيمُ الْحَلِيمُ، لَا إِلَهَ إِلَّا اللَّهُ رَبُّ الْعَرْشِ الْعَظِيمِ، لَا إِلَهَ إِلَّا اللَّهُ رَبُّ السَّمَاوَاتِ وَرَبُّ الْأَرْضِ وَرَبُّ الْعَرْشِ الْكَرِيمِ',
    transliteration: "La ilaha illAllahul-'azimul-halim, la ilaha illAllahu rabbul-'arshil-'azim, la ilaha illAllahu rabbus-samawati wa rabbul-ardi wa rabbul-'arshil-karim",
    translation: 'None has the right to be worshipped but Allah, the Mighty, the Forbearing. None has the right to be worshipped but Allah, Lord of the Mighty Throne. None has the right to be worshipped but Allah, Lord of the heavens, Lord of the earth, and Lord of the Noble Throne.',
    ref: 'Bukhari 6346 · Muslim 2730',
  },
  // ── Sickness ──────────────────────────────────────────────────────────────
  {
    id: 'sick1', tasbih: 7, category: 'Sickness', arCategory: 'المرض', title: 'For pain in the body', arTitle: 'لمن يجد ألمًا',
    arabic: 'بِسْمِ اللَّهِ (٣) — أَعُوذُ بِاللَّهِ وَقُدْرَتِهِ مِنْ شَرِّ مَا أَجِدُ وَأُحَاذِرُ (٧)',
    transliteration: "Bismillah (3 times). A'udhu billahi wa qudratihi min sharri ma ajidu wa uhadhir (7 times)",
    translation: 'Place your hand where it hurts and say: In the name of Allah (three times). I seek refuge in Allah and His power from the evil of what I feel and what I fear (seven times).',
    ref: 'Muslim 2202',
  },
  {
    id: 'sick2', category: 'Sickness', arCategory: 'المرض', title: 'Visiting the sick', arTitle: 'عيادة المريض',
    arabic: 'لَا بَأْسَ، طَهُورٌ إِنْ شَاءَ اللَّهُ',
    transliteration: "La ba's, tahurun in sha' Allah",
    translation: 'No harm — it is a purification, if Allah wills.',
    ref: 'Bukhari 3616',
  },
  // ── Duas from the Quran ───────────────────────────────────────────────────
  {
    id: 'quran1', category: 'Quranic', arCategory: 'أدعية قرآنية', title: 'Good in this world and the next', arTitle: 'ربنا آتنا في الدنيا حسنة',
    arabic: 'رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ',
    transliteration: "Rabbana atina fid-dunya hasanatan wa fil-akhirati hasanatan wa qina 'adhaban-nar",
    translation: 'Our Lord, give us good in this world and good in the Hereafter, and protect us from the punishment of the Fire.',
    ref: 'Al-Baqarah 2:201',
  },
  {
    id: 'quran2', category: 'Quranic', arCategory: 'أدعية قرآنية', title: 'Expand my chest', arTitle: 'رب اشرح لي صدري',
    arabic: 'رَبِّ اشْرَحْ لِي صَدْرِي ۝ وَيَسِّرْ لِي أَمْرِي ۝ وَاحْلُلْ عُقْدَةً مِنْ لِسَانِي ۝ يَفْقَهُوا قَوْلِي',
    transliteration: "Rabbish-rah li sadri, wa yassir li amri, wahlul 'uqdatam-min lisani, yafqahu qawli",
    translation: 'My Lord, expand my chest for me, make my task easy for me, and untie the knot from my tongue, so they may understand my speech.',
    ref: 'Ta-Ha 20:25–28',
  },
  {
    id: 'quran3', category: 'Quranic', arCategory: 'أدعية قرآنية', title: 'Increase me in knowledge', arTitle: 'رب زدني علمًا',
    arabic: 'رَبِّ زِدْنِي عِلْمًا',
    transliteration: "Rabbi zidni 'ilma",
    translation: 'My Lord, increase me in knowledge.',
    ref: 'Ta-Ha 20:114',
  },
  {
    id: 'quran4', category: 'Quranic', arCategory: 'أدعية قرآنية', title: 'Do not let our hearts deviate', arTitle: 'ربنا لا تزغ قلوبنا',
    arabic: 'رَبَّنَا لَا تُزِغْ قُلُوبَنَا بَعْدَ إِذْ هَدَيْتَنَا وَهَبْ لَنَا مِنْ لَدُنْكَ رَحْمَةً ۚ إِنَّكَ أَنْتَ الْوَهَّابُ',
    transliteration: "Rabbana la tuzigh qulubana ba'da idh hadaytana wa hab lana mil-ladunka rahmah, innaka antal-wahhab",
    translation: 'Our Lord, let not our hearts deviate after You have guided us, and grant us mercy from Yourself. Indeed, You are the Bestower.',
    ref: 'Aal Imran 3:8',
  },
  {
    id: 'quran5', category: 'Quranic', arCategory: 'أدعية قرآنية', title: 'For spouses and children', arTitle: 'قرة أعين',
    arabic: 'رَبَّنَا هَبْ لَنَا مِنْ أَزْوَاجِنَا وَذُرِّيَّاتِنَا قُرَّةَ أَعْيُنٍ وَاجْعَلْنَا لِلْمُتَّقِينَ إِمَامًا',
    transliteration: "Rabbana hab lana min azwajina wa dhurriyyatina qurrata a'yunin waj'alna lil-muttaqina imama",
    translation: 'Our Lord, grant us from among our spouses and offspring comfort to our eyes, and make us a leader for the righteous.',
    ref: 'Al-Furqan 25:74',
  },
  // ── General ───────────────────────────────────────────────────────────────
  {
    id: 'sneeze1', category: 'General', arCategory: 'عام', title: 'Sneezing', arTitle: 'العطاس',
    arabic: 'الْحَمْدُ لِلَّهِ — يَرْحَمُكَ اللَّهُ — يَهْدِيكُمُ اللَّهُ وَيُصْلِحُ بَالَكُمْ',
    transliteration: "Alhamdulillah — Yarhamukallah — Yahdikumullahu wa yuslihu balakum",
    translation: 'The one who sneezes says "All praise is for Allah". The one who hears says "May Allah have mercy on you". The sneezer replies "May Allah guide you and set your affairs right".',
    ref: 'Bukhari 6224',
  },

];

/** Folder order, colour and emoji for each category (Muslim-tab look, 3 per row). */
export const CATS: { key: string; en: string; ar: string; emoji: string; color: string }[] = [
  { key: 'Morning',     en: 'Morning',        ar: 'الصباح',            emoji: '🌅', color: '#F59E0B' },
  { key: 'Evening',     en: 'Evening',        ar: 'المساء',            emoji: '🌇', color: '#8B5CF6' },
  { key: 'After Salah', en: 'After Salah',    ar: 'بعد الصلاة',        emoji: '🕌', color: '#059B52' },
  { key: 'Dhikr',       en: 'Tasbih & Istighfar', ar: 'التسبيح والاستغفار', emoji: '📿', color: '#10B981' },
  { key: 'Sleep',       en: 'Sleep',          ar: 'النوم',             emoji: '🌙', color: '#6366F1' },
  { key: 'Wudu',        en: 'Wudu',           ar: 'الوضوء',            emoji: '💧', color: '#0EA5E9' },
  { key: 'Home',        en: 'Home',           ar: 'البيت',             emoji: '🏠', color: '#F97316' },
  { key: 'Mosque',      en: 'Mosque',         ar: 'المسجد',            emoji: '🕋', color: '#0D9488' },
  { key: 'Meals',       en: 'Food',           ar: 'الطعام',            emoji: '🍽️', color: '#EF4444' },
  { key: 'Travel',      en: 'Travel',         ar: 'السفر',             emoji: '✈️', color: '#3B82F6' },
  { key: 'Clothes',     en: 'Clothes',        ar: 'اللباس',            emoji: '👕', color: '#A855F7' },
  { key: 'Restroom',    en: 'Restroom',       ar: 'الخلاء',            emoji: '🚪', color: '#64748B' },
  { key: 'Rain',        en: 'Rain & wind',    ar: 'المطر والريح',      emoji: '🌧️', color: '#2563EB' },
  { key: 'Hardship',    en: 'Distress & worry', ar: 'الكرب والهم',     emoji: '🤲', color: '#DB2777' },
  { key: 'Sickness',    en: 'Sickness',       ar: 'المرض',             emoji: '🩺', color: '#14B8A6' },
  { key: 'Quranic',     en: 'From the Quran', ar: 'أدعية قرآنية',      emoji: '📖', color: '#B8892E' },
  { key: 'General',     en: 'General',        ar: 'عام',               emoji: '✨', color: '#EC4899' },
];
const FAV = '__fav';
const GREEN = '#059B52';
const toAr = (n: number) => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[+d]);

/** Azkar (formerly "Duas"): category folders, then the list, then one dhikr. */
export const Duas: React.FC<Props> = ({ state, onChangeState, lang, onGoBack }) => {
  const m = state.muslim || {};
  const ar = lang === 'ar';
  const A = (a: string, e: string) => (ar ? a : e);
  const [cat, setCat] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [reciting, setReciting] = useState(false);
  // Hardware BACK: tasbih → dhikr → list → folders (then the Muslim tab takes over).
  useBackHandler(reciting || open !== null || cat !== null, () => {
    if (reciting) return setReciting(false);
    if (open) return setOpen(null);
    setCat(null);
  });
  const favs: string[] = (m as any).duaFavorites || [];

  const toggleFav = (id: string) => {
    const next = favs.includes(id) ? favs.filter(f => f !== id) : [...favs, id];
    onChangeState({ muslim: { ...m, duaFavorites: next } as any });
  };
  const count = (n: number) => (ar ? `${toAr(n)} ذكر` : `${n} azkar`);
  const meta = (key: string) => CATS.find(c => c.key === key);
  const list = cat === FAV ? DUAS.filter(d => favs.includes(d.id)) : DUAS.filter(d => d.category === cat);
  const openDua = DUAS.find(d => d.id === open);

  const Header: React.FC<{ title: string; emoji: string; onBack?: () => void }> = ({ title, emoji, onBack }) => (
    <div style={{ display: 'flex', alignItems: 'center', padding: '10px 0 12px', position: 'relative' }}>
      {onBack && (
        <button onClick={onBack} aria-label={A('رجوع', 'Back')}
          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: GREEN, fontSize: 28, lineHeight: 1, flexShrink: 0, zIndex: 1 }}>
          ‹
        </button>
      )}
      <div style={{ position: 'absolute', left: 0, right: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, pointerEvents: 'none' }}>
        <span style={{ fontSize: 18 }}>{emoji}</span>
        <span style={{ color: '#fff', fontWeight: 900, fontSize: 16 }}>{title}</span>
      </div>
    </div>
  );

  // Tasbih target: the Sunnah count if there is one; else 33 for a short dhikr, 1 for a long one.
  const targetOf = (d: Dua) => d.tasbih ?? d.repeat ?? (d.arabic.length <= 60 ? 33 : 1);

  // ── Reciting one dhikr in the tasbih ────────────────────────────────────
  if (openDua && reciting) {
    return (
      <div style={{ height: '100%', overflowY: 'auto' }}>
        <Dhikr state={state} onChangeState={onChangeState} lang={lang}
          custom={{ ar: openDua.arabic, title: ar ? openDua.arTitle : openDua.title, target: targetOf(openDua), onBack: () => setReciting(false) }} />
      </div>
    );
  }

  // ── One dhikr ───────────────────────────────────────────────────────────
  if (openDua) {
    const c = meta(openDua.category);
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderBottom: '1px solid rgba(255,255,255,.08)', flexShrink: 0 }}>
          <button onClick={() => { setOpen(null); setReciting(false); }} aria-label={A('رجوع', 'Back')} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: GREEN, fontSize: 28, lineHeight: 1 }}>
            ‹
          </button>
          <div style={{ flex: 1, color: '#fff', fontWeight: 800, fontSize: 15, textAlign: 'center' }}>
            {ar ? openDua.arTitle : openDua.title}
          </div>
          <button onClick={() => toggleFav(openDua.id)} aria-label={A('المفضلة', 'Favourite')} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}>
            <Icon name="star" sz={20} col={favs.includes(openDua.id) ? '#FAC775' : 'rgba(255,255,255,.4)'} />
          </button>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: '18px 16px 40px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
            <span style={{ color: 'rgba(255,255,255,.45)', fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: 1 }}>
              {c ? `${c.emoji} ${A(c.ar, c.en)}` : (ar ? openDua.arCategory : openDua.category)}
            </span>
            {openDua.repeat && (
              <span style={{ fontSize: 12, fontWeight: 900, padding: '3px 9px', borderRadius: 10, background: 'rgba(250,199,117,.15)', color: '#FAC775' }}>
                {A(`${toAr(openDua.repeat)} مرات`, `${openDua.repeat}×`)}
              </span>
            )}
          </div>
          <div style={{ color: '#fff', fontFamily: 'serif', fontSize: 26, lineHeight: 2.1, textAlign: 'right', direction: 'rtl', marginBottom: 20, padding: 16, background: 'rgba(5,155,82,.08)', borderRadius: 16, border: '1px solid rgba(5,155,82,.2)' }}>
            {openDua.arabic}
          </div>
          <button onClick={() => setReciting(true)}
            style={{ width: '100%', marginBottom: 18, padding: '13px 0', borderRadius: 14, border: 'none', cursor: 'pointer',
              background: GREEN, color: '#fff', fontWeight: 900, fontSize: 15, boxShadow: '0 6px 18px rgba(5,155,82,.35)' }}>
            📿 {A(`اقرأه في السبحة · ${toAr(targetOf(openDua))}`, `Recite in tasbih · ${targetOf(openDua)}×`)}
          </button>
          <div style={{ color: 'rgba(255,255,255,.5)', fontSize: 13, fontStyle: 'italic', lineHeight: 1.7, marginBottom: 16, padding: '0 4px' }}>
            {openDua.transliteration}
          </div>
          <div style={{ background: 'rgba(255,255,255,.04)', border: '1px solid rgba(255,255,255,.08)', borderRadius: 14, padding: '14px 16px' }}>
            <div style={{ color: 'rgba(255,255,255,.4)', fontSize: 12, fontWeight: 700, marginBottom: 8, textTransform: 'uppercase' }}>
              {A('المعنى', 'Meaning')}
            </div>
            <div style={{ color: 'rgba(255,255,255,.85)', fontSize: 14, lineHeight: 1.7 }}>
              {openDua.translation}
            </div>
          </div>
          {openDua.ref && (
            <div style={{ color: 'rgba(255,255,255,.4)', fontSize: 12, marginTop: 12, padding: '0 4px' }}>
              📚 {openDua.ref}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── One category: the list ──────────────────────────────────────────────
  if (cat) {
    const c = meta(cat);
    const title = cat === FAV ? A('المفضلة', 'Favourites') : c ? A(c.ar, c.en) : cat;
    return (
      <div style={{ height: '100%', overflowY: 'auto', padding: '10px 14px 24px', boxSizing: 'border-box' }}>
        <Header title={title} emoji={cat === FAV ? '⭐' : c?.emoji || '🤲'} onBack={() => setCat(null)} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {list.map(dua => (
            <button key={dua.id} onClick={() => setOpen(dua.id)}
              style={{ display: 'flex', alignItems: 'flex-start', gap: 12, textAlign: ar ? 'right' : 'left',
                background: 'rgba(255,255,255,.04)', border: '1px solid rgba(255,255,255,.07)', borderRadius: 14,
                padding: '13px 14px', cursor: 'pointer', color: '#fff' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontWeight: 700, fontSize: 14, flex: 1 }}>{ar ? dua.arTitle : dua.title}</span>
                  {dua.repeat && (
                    <span style={{ fontSize: 12, fontWeight: 900, padding: '2px 7px', borderRadius: 8, background: 'rgba(250,199,117,.15)', color: '#FAC775', flexShrink: 0 }}>
                      {A(`${toAr(dua.repeat)}×`, `${dua.repeat}×`)}
                    </span>
                  )}
                  {favs.includes(dua.id) && <Icon name="star" sz={14} col="#FAC775" />}
                </div>
                <div style={{ fontFamily: 'serif', fontSize: 15, color: 'rgba(255,255,255,.75)', marginTop: 8, direction: 'rtl', textAlign: 'right', lineHeight: 1.9 }}>
                  {dua.arabic.length > 80 ? dua.arabic.substring(0, 80) + '…' : dua.arabic}
                </div>
              </div>
            </button>
          ))}
          {list.length === 0 && (
            <div style={{ color: 'rgba(255,255,255,.45)', fontSize: 13, textAlign: 'center', padding: '30px 10px' }}>
              {A('اضغط ⭐ داخل أي ذكر لإضافته هنا.', 'Tap ⭐ inside any dhikr to save it here.')}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── Folders, 3 per row ──────────────────────────────────────────────────
  const tiles = [
    ...(favs.length ? [{ key: FAV, en: 'Favourites', ar: 'المفضلة', emoji: '⭐', color: '#D4A843' }] : []),
    ...CATS.filter(c => DUAS.some(d => d.category === c.key)),
  ];
  return (
    <div style={{ height: '100%', overflowY: 'auto', padding: '10px 14px 24px', boxSizing: 'border-box' }}>
      <Header title={A('الأذكار', 'Azkar')} emoji="🤲" onBack={onGoBack} />
      <div style={{ color: 'rgba(255,255,255,.45)', fontSize: 12, textAlign: 'center', marginBottom: 12 }}>
        {A(`${toAr(DUAS.length)} ذكرًا ودعاءً من القرآن والسنة`, `${DUAS.length} azkar & duas from the Quran and Sunnah`)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 9 }}>
        {tiles.map(t => {
          const n = t.key === FAV ? favs.length : DUAS.filter(d => d.category === t.key).length;
          return (
            <button key={t.key} onClick={() => setCat(t.key)}
              style={{ ...folderStyle(t.color), position: 'relative', overflow: 'hidden', borderRadius: 16,
                padding: '12px 6px 10px', minHeight: 96, cursor: 'pointer', textAlign: 'center',
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
              <CornerBubble />
              <span style={{ position: 'relative', fontSize: 26, lineHeight: 1 }}>{t.emoji}</span>
              <span style={{ position: 'relative', fontSize: 12, fontWeight: 900, color: '#fff', lineHeight: 1.2, textShadow: FOLDER_TEXT_SHADOW }}>
                {A(t.ar, t.en)}
              </span>
              <span style={{ position: 'relative', fontSize: 12, fontWeight: 700, color: 'rgba(255,255,255,0.8)' }}>{count(n)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
