-- phpMyAdmin SQL Dump
-- version 5.2.1
-- https://www.phpmyadmin.net/
--
-- Host: 127.0.0.1
-- Generation Time: Nov 19, 2026 at 04:58 AM
-- Server version: 10.4.32-MariaDB
-- PHP Version: 8.2.12

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Database: `playback_sys`
--

-- --------------------------------------------------------

--
-- Table structure for table `admins`
--

CREATE TABLE `admins` (
  `admin_id` int(11) NOT NULL,
  `username` varchar(100) NOT NULL,
  `password_hash` varchar(255) NOT NULL,
  `full_name` varchar(255) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `admins`
--

INSERT INTO `admins` (`admin_id`, `username`, `password_hash`, `full_name`, `created_at`) VALUES
(2, 'diaz_pathi', 'd36a36c25ffe288126d40000c6c5714e', 'Lakshitha Kaveen Diaz Pathinayake', '2026-10-11 15:07:20');

-- --------------------------------------------------------

--
-- Table structure for table `band_members`
--

CREATE TABLE `band_members` (
  `member_id` int(11) NOT NULL,
  `member_name` varchar(255) NOT NULL,
  `instrument_role` varchar(100) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `band_members`
--

INSERT INTO `band_members` (`member_id`, `member_name`, `instrument_role`) VALUES
(1, 'Diaz Pathi', 'Keyboardist'),
(2, 'Tharusha', 'Lead Guitarist'),
(3, 'Rashmika', 'Rhythm Guitarist'),
(4, 'Matheesha', 'Bass Guitarist'),
(5, 'Dinuka', 'Drummer'),
(6, 'Nilushka', 'Percussionist'),
(9, 'Vimukthi', 'Singer'),
(10, 'Thisara', 'Singer'),
(11, 'Nalindu', 'Singer');

-- --------------------------------------------------------

--
-- Table structure for table `custom_arrangement_lines`
--

CREATE TABLE `custom_arrangement_lines` (
  `line_id` int(11) NOT NULL,
  `ca_id` int(11) NOT NULL,
  `order_number` int(11) NOT NULL,
  `lyrics_text` text DEFAULT NULL,
  `chords_text` varchar(100) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `section_lines`
--

CREATE TABLE `section_lines` (
  `line_id` int(11) NOT NULL,
  `sequence_id` int(11) NOT NULL,
  `order_number` int(11) NOT NULL,
  `lyrics_text` text NOT NULL,
  `chords_text` varchar(100) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `section_lines`
--

INSERT INTO `section_lines` (`line_id`, `sequence_id`, `order_number`, `lyrics_text`, `chords_text`) VALUES
(1, 4, 1, 'හිනැහෙන්නේ මන්', 'Cm | - | - | Ab'),
(2, 4, 2, 'මේ විල් තීරේ පියමැන්නේ', 'Bb | - | - | Gm'),
(3, 4, 3, 'ඔබ එක්ක මන්', 'Cm | - | - | Ab'),
(4, 4, 4, 'මේ ගංගාවේ පැදයන්නේ', 'Bb | - | - | Gm'),
(5, 4, 5, 'ඔබ හින්දා මන්', 'Cm | - | - | Ab'),
(6, 4, 6, 'මේ සංසාරේ සැනසෙන්නේ', 'Bb | - | - | Gm'),
(7, 4, 7, 'අත ගන්න රැක ගන්න', 'Fm | - | - | Gm'),
(8, 4, 8, 'මට ඉන්න නිල් නයනියේ', 'Ab | - | - | Bb'),
(9, 5, 1, '', 'Cm | Ab | Bb | Gm'),
(10, 5, 2, '', 'Cm | Ab | Bb | Gm'),
(16, 6, 1, 'කිසිදා අඳුරේ හඬවන්නෙ නෑ', 'Cm | Ab | Bb'),
(17, 6, 2, '(හඬවන්නෙ නෑ)', 'Gm | - | - | -'),
(18, 6, 3, 'හැඬුවත් සොඳුරේ රිදවන්නෙ නෑ', 'Cm | Ab | Bb'),
(19, 6, 4, '(රිදවන්නෙ නෑ)', 'Gm | - | - | -'),
(20, 6, 5, 'දිවියේ මතු දා තනිවෙන්නෙ නෑ', 'Cm | Ab | Bb | Gm'),
(21, 6, 6, 'ජිවිතේ හසරැල් ආදරේ අභිමණ්', 'Fm | Gm | Ab | Bb'),
(22, 6, 7, 'සිහිනේ සැතපී අපි ඉන්නෙ නෑ', 'Cm | Ab | Bb | Gm'),
(23, 6, 8, 'පවනේ සැඟවී අපි යන්නෙ නෑ', 'Cm | Ab | Bb | Gm'),
(24, 6, 9, 'මෙලොවේ කිසිදා වෙන්වෙන්නෙ නෑ', 'Cm | Ab | Bb | Gm'),
(25, 6, 10, 'ප්රේමයෙ අරුමේ', 'Fm | Gm | - | -'),
(26, 6, 11, 'ඒ ඔබේ මහිමේ', 'Ab | Bb | - | -'),
(27, 8, 1, 'කිසිදා අඳුරේ හඬවන්නෙ නෑ', 'Cm | Ab | Bb | Gm'),
(28, 8, 2, 'හැඬුවත් සොඳුරේ රිදවන්නෙ නෑ', 'Cm | Ab | Bb | Gm'),
(29, 8, 3, 'දිවියේ මතු දා තනිවෙන්නෙ නෑ', 'Cm | Ab | Bb | Gm'),
(30, 8, 4, 'ජිවිතේ හසරැල් ආදරේ අභිමණ්', 'Fm | Gm | Ab | Bb'),
(31, 9, 1, '', 'Cm | Ab | Bb | Gm'),
(32, 9, 2, '', 'Cm | Ab | Bb | Gm'),
(33, 9, 3, '', 'Cm | Ab | Bb | Gm'),
(34, 9, 4, '', 'Fm | Gm | Ab | Bb'),
(35, 10, 1, '', 'Dm | Bb | Gm | C'),
(36, 10, 2, '', 'Dm | Bb | Gm | C'),
(37, 10, 3, '', 'Dm | Bb | Gm | C'),
(38, 10, 4, '', 'Dm | Bb | Gm | C'),
(39, 11, 1, 'රන්වන් මල්දම් සොද ගොතා මා අතින්', 'Dm | - | - | Bb'),
(40, 11, 2, 'ගෙන නිල් වරලස හැඩ දමා සිතින්', 'C | - | - | Dm'),
(41, 11, 3, 'මන්මත් කරදා මුදු සිනහ මල් සරින්', 'Dm | - | - | Bb'),
(42, 11, 4, 'සැනසෙන්නම් සොඳුර නුඹ මතින්', 'C | - | - | Dm'),
(47, 12, 1, 'ඔය මුදු පහසෙ දැවටෙන්න මගෙ ජීවිතේ', 'Dm | Bb | C | Dm'),
(48, 12, 2, 'සඳ කිරණක්ව සරසන්න මගෙ ආදරේ', 'Dm | Bb | C | Dm'),
(49, 12, 3, 'මට පවසන්න ඔය නෙතඟෙ බැඳි ආදරේ', 'Bb | C | Am | Dm'),
(50, 12, 4, 'මගෙ හිත තාම නුඹ ගාව රැඳිලා තියේ', 'Bb | C | Am | Dm'),
(51, 13, 1, 'Thru da hard times i love u so much', 'Dm | - | - | Gm'),
(52, 13, 2, 'Thru da hard times i love u so much', 'Gm | - | - | Dm'),
(53, 14, 1, 'තුරුලට රැගෙන ආදරෙන් සිඹිමින්', 'Dm | - | - | Bb'),
(54, 14, 2, 'හැඟුමක පැහැය නුඹෙ දෙතොලෙ තබමින්', 'C | - | - | Am'),
(55, 14, 3, 'හෙමිහිට ළමැද මත හුස්ම තබමින්', 'Gm | - | - | F'),
(56, 14, 4, 'සෙනෙහෙස පතමි නුඹෙ දැහැනෙ රැඳෙමින්', 'C | - | - | Dm'),
(57, 15, 1, 'Now ma take you back to the year 94', 'Dm | - | - | Bb'),
(58, 15, 2, 'I was pulling like a Ferrari the night before', 'C | - | - | Am'),
(59, 15, 3, 'I got up 4 to 5, 6 in ma studio', 'Dm | - | - | Bb'),
(60, 15, 4, 'We don\'t wave 4 5\'s just to rock the show', 'C | - | - | Am'),
(61, 15, 5, 'You don\'t have to do drugs to be a rap star', 'Dm | - | - | Bb'),
(62, 15, 6, 'Listen up you before trying being gangster', 'C | - | - | Am'),
(63, 15, 7, 'You want to know how I do it so lighter', 'Dm | - | - | Bb'),
(64, 15, 8, 'I\'ll score ma goals like Manchester United', 'Gm | - | - | C'),
(65, 13, 3, 'Thru da hard times i love u so much', 'Dm | - | - | Gm'),
(66, 13, 4, 'Thru da hard times i love u so much', 'Gm | - | - | Dm'),
(67, 16, 1, 'තුරුලට රැගෙන ආදරෙන් සිඹිමින්', 'Dm | - | - | Bb'),
(68, 16, 2, 'හැඟුමක පැහැය නුඹෙ දෙතොලෙ තබමින්', 'C | - | - | Am'),
(69, 16, 3, 'යහනක සතපවා සිහින දකිමින්', 'Gm | - | - | F'),
(70, 16, 4, 'මියැදුණු සඳක නුඹ පතමි ස්නේහෙන්', 'C | - | - | Dm'),
(71, 17, 1, 'රූ රූ රුරූ රූරූ රූරූරූ රූ රූරූරූ', 'Dm | Bb | C | Dm'),
(72, 17, 2, 'රූ රූ රුරූ රූරූ රූරූරූ රූ රූරූරූ', 'Dm | Bb | C | Dm'),
(73, 17, 3, 'රූ රූ රුරූ රූරූ රූරූරූ රූ රූරූරූ', 'Bb | C | Am | Dm'),
(74, 17, 4, 'රූ රූ රුරූ රූරූ රූරූරූ රූ රූරූරූ', 'Bb | C | Am | Dm'),
(75, 13, 5, 'හා හා හා හා හා හා......', 'Dm | - | - | Bb'),
(76, 13, 6, 'හා හා හා හා හා හා......', 'C | - | - | Am'),
(77, 13, 7, 'හා හා හා හා හා හා......', 'C | - | - | Bb'),
(78, 13, 8, 'හා හා හා හා හා හා......', 'C | - | - | Dm'),
(79, 18, 1, 'ආ..........ආ..........', 'Cm | Ab | Bb | Gm'),
(80, 18, 2, 'ආ..........ආ..........', 'Cm | Ab | Bb | Gm'),
(81, 18, 3, 'ආ..........ආ..........', 'Cm | Ab | Bb | Gm'),
(82, 18, 4, 'ආ..........ආ..........', 'Fm | Gm | Ab | Bb'),
(83, 18, 5, '', 'Cm | Ab | Bb | Gm'),
(84, 18, 6, '', 'Cm | Ab | Bb | Gm'),
(85, 18, 7, '', 'Cm | Ab | Bb | Gm'),
(86, 18, 8, '', 'Fm | Gm | Ab | Bb');

-- --------------------------------------------------------

--
-- Table structure for table `sessions`
--

CREATE TABLE `sessions` (
  `session_id` int(11) NOT NULL,
  `session_name` varchar(255) NOT NULL,
  `event_date` datetime DEFAULT current_timestamp(),
  `venue` varchar(255) DEFAULT NULL,
  `status` varchar(50) DEFAULT 'PLANNED',
  `notes` text DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `sessions`
--

INSERT INTO `sessions` (`session_id`, `session_name`, `event_date`, `venue`, `status`, `notes`) VALUES
(4, 'හිනැහෙන්නේ මන් Practise', '2026-11-09 00:00:00', 'Neon Studio', 'REHEARSAL', '');

-- --------------------------------------------------------

--
-- Table structure for table `session_items`
--

CREATE TABLE `session_items` (
  `session_item_id` int(11) NOT NULL,
  `session_id` int(11) NOT NULL,
  `sequence_no` int(11) NOT NULL,
  `item_type` varchar(20) NOT NULL,
  `target_id` int(11) NOT NULL,
  `ableton_cue_marker` varchar(100) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `session_lines`
--

CREATE TABLE `session_lines` (
  `session_line_id` int(11) NOT NULL,
  `session_id` int(11) NOT NULL,
  `session_setlist_id` int(11) NOT NULL,
  `setlist_id` int(11) NOT NULL,
  `set_order` int(11) NOT NULL DEFAULT 1,
  `item_order` int(11) NOT NULL DEFAULT 1,
  `line_order` int(11) NOT NULL,
  `item_type` varchar(50) NOT NULL DEFAULT 'STANDARD',
  `target_id` int(11) DEFAULT NULL,
  `source_line_id` int(11) DEFAULT NULL,
  `song_id` int(11) DEFAULT NULL,
  `song_title` varchar(255) DEFAULT NULL,
  `section_name` varchar(255) DEFAULT NULL,
  `artist` varchar(255) DEFAULT NULL,
  `chords_text` varchar(255) DEFAULT NULL,
  `lyrics_text` text DEFAULT NULL,
  `ableton_position` varchar(50) DEFAULT NULL,
  `notes` varchar(255) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `session_lines`
--

INSERT INTO `session_lines` (`session_line_id`, `session_id`, `session_setlist_id`, `setlist_id`, `set_order`, `item_order`, `line_order`, `item_type`, `target_id`, `source_line_id`, `song_id`, `song_title`, `section_name`, `artist`, `chords_text`, `lyrics_text`, `ableton_position`, `notes`, `created_at`, `updated_at`) VALUES
(1708, 4, 9, 1, 1, 1, 2, 'STANDARD', 5, NULL, 3, 'හිනැහෙන්නේ මන්', 'Intro', 'Ranindu', '', 'INTRO', '3.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1709, 4, 9, 1, 1, 1, 3, 'STANDARD', 5, 9, 3, 'හිනැහෙන්නේ මන්', 'Intro', 'Ranindu', 'Cm | Ab | Bb | Gm', '', '4.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1710, 4, 9, 1, 1, 1, 4, 'STANDARD', 5, 10, 3, 'හිනැහෙන්නේ මන්', 'Intro', 'Ranindu', 'Cm | Ab | Bb | Gm', '', '6.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1711, 4, 9, 1, 1, 2, 5, 'STANDARD', 4, NULL, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', '', 'CHORUS', '7.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1712, 4, 9, 1, 1, 2, 6, 'STANDARD', 4, 1, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Cm | - | - | Ab', 'හිනැහෙන්නේ මන්', '8.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1713, 4, 9, 1, 1, 2, 7, 'STANDARD', 4, 2, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Bb | - | - | Gm', 'මේ විල් තීරේ පියමැන්නේ', '8.4', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1714, 4, 9, 1, 1, 2, 8, 'STANDARD', 4, 3, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Cm | - | - | Ab', 'ඔබ එක්ක මන්', '10.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1715, 4, 9, 1, 1, 2, 9, 'STANDARD', 4, 4, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Bb | - | - | Gm', 'මේ ගංගාවේ පැදයන්නේ', '10.4', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1716, 4, 9, 1, 1, 2, 10, 'STANDARD', 4, 5, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Cm | - | - | Ab', 'ඔබ හින්දා මන්', '12.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1717, 4, 9, 1, 1, 2, 11, 'STANDARD', 4, 6, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Bb | - | - | Gm', 'මේ සංසාරේ සැනසෙන්නේ', '12.4', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1718, 4, 9, 1, 1, 2, 12, 'STANDARD', 4, 7, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Fm | - | - | Gm', 'අත ගන්න රැක ගන්න', '14.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1719, 4, 9, 1, 1, 2, 13, 'STANDARD', 4, 8, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Ab | - | - | Bb', 'මට ඉන්න නිල් නයනියේ', '15.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1720, 4, 9, 1, 1, 3, 14, 'STANDARD', 6, NULL, 3, 'හිනැහෙන්නේ මන්', 'Verse 1', 'Ranindu', '', 'VERSE', '15.3', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1721, 4, 9, 1, 1, 3, 15, 'STANDARD', 6, 16, 3, 'හිනැහෙන්නේ මන්', 'Verse 1', 'Ranindu', 'Cm | Ab | Bb', 'කිසිදා අඳුරේ හඬවන්නෙ නෑ', '16.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1722, 4, 9, 1, 1, 3, 16, 'STANDARD', 6, 17, 3, 'හිනැහෙන්නේ මන්', 'Verse 1', 'Ranindu', 'Gm | - | - | -', '(හඬවන්නෙ නෑ)', '17.3', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1723, 4, 9, 1, 1, 3, 17, 'STANDARD', 6, 18, 3, 'හිනැහෙන්නේ මන්', 'Verse 1', 'Ranindu', 'Cm | Ab | Bb', 'හැඬුවත් සොඳුරේ රිදවන්නෙ නෑ', '18.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1724, 4, 9, 1, 1, 3, 18, 'STANDARD', 6, 19, 3, 'හිනැහෙන්නේ මන්', 'Verse 1', 'Ranindu', 'Gm | - | - | -', '(රිදවන්නෙ නෑ)', '19.3', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1725, 4, 9, 1, 1, 3, 19, 'STANDARD', 6, 20, 3, 'හිනැහෙන්නේ මන්', 'Verse 1', 'Ranindu', 'Cm | Ab | Bb | Gm', 'දිවියේ මතු දා තනිවෙන්නෙ නෑ', '20.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1726, 4, 9, 1, 1, 3, 20, 'STANDARD', 6, 21, 3, 'හිනැහෙන්නේ මන්', 'Verse 1', 'Ranindu', 'Fm | Gm | Ab | Bb', 'ජිවිතේ හසරැල් ආදරේ අභිමණ්', '22.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1727, 4, 9, 1, 1, 3, 21, 'STANDARD', 6, NULL, 3, 'හිනැහෙන්නේ මන්', 'Verse 1', 'Ranindu', '', 'REPEAT', '23.3', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1728, 4, 9, 1, 1, 3, 22, 'STANDARD', 6, 22, 3, 'හිනැහෙන්නේ මන්', 'Verse 1', 'Ranindu', 'Cm | Ab | Bb | Gm', 'සිහිනේ සැතපී අපි ඉන්නෙ නෑ', '24.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1729, 4, 9, 1, 1, 3, 23, 'STANDARD', 6, 23, 3, 'හිනැහෙන්නේ මන්', 'Verse 1', 'Ranindu', 'Cm | Ab | Bb | Gm', 'පවනේ සැඟවී අපි යන්නෙ නෑ', '26.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1730, 4, 9, 1, 1, 3, 24, 'STANDARD', 6, 24, 3, 'හිනැහෙන්නේ මන්', 'Verse 1', 'Ranindu', 'Cm | Ab | Bb | Gm', 'මෙලොවේ කිසිදා වෙන්වෙන්නෙ නෑ', '28.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1731, 4, 9, 1, 1, 3, 25, 'STANDARD', 6, 25, 3, 'හිනැහෙන්නේ මන්', 'Verse 1', 'Ranindu', 'Fm | Gm | - | -', 'ප්රේමයෙ අරුමේ', '30.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1732, 4, 9, 1, 1, 3, 26, 'STANDARD', 6, 26, 3, 'හිනැහෙන්නේ මන්', 'Verse 1', 'Ranindu', 'Ab | Bb | - | -', 'ඒ ඔබේ මහිමේ', '31.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1733, 4, 9, 1, 1, 4, 27, 'STANDARD', 4, NULL, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', '', 'CHORUS', '31.3', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1734, 4, 9, 1, 1, 4, 28, 'STANDARD', 4, 1, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Cm | - | - | Ab', 'හිනැහෙන්නේ මන්', '32.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1735, 4, 9, 1, 1, 4, 29, 'STANDARD', 4, 2, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Bb | - | - | Gm', 'මේ විල් තීරේ පියමැන්නේ', '32.4', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1736, 4, 9, 1, 1, 4, 30, 'STANDARD', 4, 3, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Cm | - | - | Ab', 'ඔබ එක්ක මන්', '34.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1737, 4, 9, 1, 1, 4, 31, 'STANDARD', 4, 4, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Bb | - | - | Gm', 'මේ ගංගාවේ පැදයන්නේ', '34.4', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1738, 4, 9, 1, 1, 4, 32, 'STANDARD', 4, 5, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Cm | - | - | Ab', 'ඔබ හින්දා මන්', '36.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1739, 4, 9, 1, 1, 4, 33, 'STANDARD', 4, 6, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Bb | - | - | Gm', 'මේ සංසාරේ සැනසෙන්නේ', '36.4', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1740, 4, 9, 1, 1, 4, 34, 'STANDARD', 4, 7, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Fm | - | - | Gm', 'අත ගන්න රැක ගන්න', '38.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1741, 4, 9, 1, 1, 4, 35, 'STANDARD', 4, 8, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Ab | - | - | Bb', 'මට ඉන්න නිල් නයනියේ', '39.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1742, 4, 9, 1, 1, 5, 36, 'STANDARD', 4, NULL, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', '', 'REPEAT', '39.3', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1743, 4, 9, 1, 1, 5, 37, 'STANDARD', 4, 1, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Cm | - | - | Ab', 'හිනැහෙන්නේ මන්', '40.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1744, 4, 9, 1, 1, 5, 38, 'STANDARD', 4, 2, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Bb | - | - | Gm', 'මේ විල් තීරේ පියමැන්නේ', '40.4', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1745, 4, 9, 1, 1, 5, 39, 'STANDARD', 4, 3, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Cm | - | - | Ab', 'ඔබ එක්ක මන්', '42.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1746, 4, 9, 1, 1, 5, 40, 'STANDARD', 4, 4, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Bb | - | - | Gm', 'මේ ගංගාවේ පැදයන්නේ', '42.4', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1747, 4, 9, 1, 1, 5, 41, 'STANDARD', 4, 5, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Cm | - | - | Ab', 'ඔබ හින්දා මන්', '44.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1748, 4, 9, 1, 1, 5, 42, 'STANDARD', 4, 6, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Bb | - | - | Gm', 'මේ සංසාරේ සැනසෙන්නේ', '44.4', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1749, 4, 9, 1, 1, 5, 43, 'STANDARD', 4, 7, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Fm | - | - | Gm', 'අත ගන්න රැක ගන්න', '46.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1750, 4, 9, 1, 1, 5, 44, 'STANDARD', 4, 8, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Ab | - | - | Bb', 'මට ඉන්න නිල් නයනියේ', '47.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1751, 4, 9, 1, 1, 6, 45, 'STANDARD', 9, NULL, 3, 'හිනැහෙන්නේ මන්', 'Interlude', 'Ranindu', '', 'INTERLUDE', '47.3', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1752, 4, 9, 1, 1, 6, 46, 'STANDARD', 9, 31, 3, 'හිනැහෙන්නේ මන්', 'Interlude', 'Ranindu', 'Cm | Ab | Bb | Gm', '', '48.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1753, 4, 9, 1, 1, 6, 47, 'STANDARD', 9, 32, 3, 'හිනැහෙන්නේ මන්', 'Interlude', 'Ranindu', 'Cm | Ab | Bb | Gm', '', '50.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1754, 4, 9, 1, 1, 6, 48, 'STANDARD', 9, 33, 3, 'හිනැහෙන්නේ මන්', 'Interlude', 'Ranindu', 'Cm | Ab | Bb | Gm', '', '52.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1755, 4, 9, 1, 1, 6, 49, 'STANDARD', 9, 34, 3, 'හිනැහෙන්නේ මන්', 'Interlude', 'Ranindu', 'Fm | Gm | Ab | Bb', '', '54.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1756, 4, 9, 1, 1, 7, 50, 'STANDARD', 8, NULL, 3, 'හිනැහෙන්නේ මන්', 'Verse 2', 'Ranindu', '', 'VERSE 2', '55.3', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1757, 4, 9, 1, 1, 7, 51, 'STANDARD', 8, 27, 3, 'හිනැහෙන්නේ මන්', 'Verse 2', 'Ranindu', 'Cm | Ab | Bb | Gm', 'කිසිදා අඳුරේ හඬවන්නෙ නෑ', '56.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1758, 4, 9, 1, 1, 7, 52, 'STANDARD', 8, 28, 3, 'හිනැහෙන්නේ මන්', 'Verse 2', 'Ranindu', 'Cm | Ab | Bb | Gm', 'හැඬුවත් සොඳුරේ රිදවන්නෙ නෑ', '58.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1759, 4, 9, 1, 1, 7, 53, 'STANDARD', 8, 29, 3, 'හිනැහෙන්නේ මන්', 'Verse 2', 'Ranindu', 'Cm | Ab | Bb | Gm', 'දිවියේ මතු දා තනිවෙන්නෙ නෑ', '60.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1760, 4, 9, 1, 1, 7, 54, 'STANDARD', 8, 30, 3, 'හිනැහෙන්නේ මන්', 'Verse 2', 'Ranindu', 'Fm | Gm | Ab | Bb', 'ජිවිතේ හසරැල් ආදරේ අභිමණ්', '62.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1761, 4, 9, 1, 1, 8, 55, 'STANDARD', 4, NULL, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', '', 'CHORUS', '63.3', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1762, 4, 9, 1, 1, 8, 56, 'STANDARD', 4, 1, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Cm | - | - | Ab', 'හිනැහෙන්නේ මන්', '64.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1763, 4, 9, 1, 1, 8, 57, 'STANDARD', 4, 2, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Bb | - | - | Gm', 'මේ විල් තීරේ පියමැන්නේ', '64.4', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1764, 4, 9, 1, 1, 8, 58, 'STANDARD', 4, 3, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Cm | - | - | Ab', 'ඔබ එක්ක මන්', '66.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1765, 4, 9, 1, 1, 8, 59, 'STANDARD', 4, 4, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Bb | - | - | Gm', 'මේ ගංගාවේ පැදයන්නේ', '66.4', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1766, 4, 9, 1, 1, 8, 60, 'STANDARD', 4, 5, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Cm | - | - | Ab', 'ඔබ හින්දා මන්', '68.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1767, 4, 9, 1, 1, 8, 61, 'STANDARD', 4, 6, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Bb | - | - | Gm', 'මේ සංසාරේ සැනසෙන්නේ', '68.4', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1768, 4, 9, 1, 1, 8, 62, 'STANDARD', 4, 7, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Fm | - | - | Gm', 'අත ගන්න රැක ගන්න', '70.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1769, 4, 9, 1, 1, 8, 63, 'STANDARD', 4, 8, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Ab | - | - | Bb', 'මට ඉන්න නිල් නයනියේ', '71.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1770, 4, 9, 1, 1, 9, 64, 'STANDARD', 4, NULL, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', '', 'REPEAT', '71.3', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1771, 4, 9, 1, 1, 9, 65, 'STANDARD', 4, 1, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Cm | - | - | Ab', 'හිනැහෙන්නේ මන්', '72.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1772, 4, 9, 1, 1, 9, 66, 'STANDARD', 4, 2, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Bb | - | - | Gm', 'මේ විල් තීරේ පියමැන්නේ', '72.4', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1773, 4, 9, 1, 1, 9, 67, 'STANDARD', 4, 3, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Cm | - | - | Ab', 'ඔබ එක්ක මන්', '74.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1774, 4, 9, 1, 1, 9, 68, 'STANDARD', 4, 4, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Bb | - | - | Gm', 'මේ ගංගාවේ පැදයන්නේ', '74.4', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1775, 4, 9, 1, 1, 9, 69, 'STANDARD', 4, 5, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Cm | - | - | Ab', 'ඔබ හින්දා මන්', '76.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1776, 4, 9, 1, 1, 9, 70, 'STANDARD', 4, 6, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Bb | - | - | Gm', 'මේ සංසාරේ සැනසෙන්නේ', '76.4', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1777, 4, 9, 1, 1, 9, 71, 'STANDARD', 4, 7, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Fm | - | - | Gm', 'අත ගන්න රැක ගන්න', '78.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1778, 4, 9, 1, 1, 9, 72, 'STANDARD', 4, 8, 3, 'හිනැහෙන්නේ මන්', 'Chorus', 'Ranindu', 'Ab | - | - | Bb', 'මට ඉන්න නිල් නයනියේ', '79.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1780, 4, 9, 1, 1, 10, 74, 'STANDARD', 18, 79, 3, 'හිනැහෙන්නේ මන්', 'Outro', 'Ranindu', 'Cm | Ab | Bb | Gm', 'ආ..........ආ..........', '80.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1781, 4, 9, 1, 1, 10, 75, 'STANDARD', 18, 80, 3, 'හිනැහෙන්නේ මන්', 'Outro', 'Ranindu', 'Cm | Ab | Bb | Gm', 'ආ..........ආ..........', '82.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1782, 4, 9, 1, 1, 10, 76, 'STANDARD', 18, 81, 3, 'හිනැහෙන්නේ මන්', 'Outro', 'Ranindu', 'Cm | Ab | Bb | Gm', 'ආ..........ආ..........', '84.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1783, 4, 9, 1, 1, 10, 77, 'STANDARD', 18, 82, 3, 'හිනැහෙන්නේ මන්', 'Outro', 'Ranindu', 'Fm | Gm | Ab | Bb', 'ආ..........ආ..........', '86.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1784, 4, 9, 1, 1, 10, 79, 'STANDARD', 18, 83, 3, 'හිනැහෙන්නේ මන්', 'Outro', 'Ranindu', 'Cm | Ab | Bb | Gm', '', '88.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1785, 4, 9, 1, 1, 10, 80, 'STANDARD', 18, 84, 3, 'හිනැහෙන්නේ මන්', 'Outro', 'Ranindu', 'Cm | Ab | Bb | Gm', '', '90.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1786, 4, 9, 1, 1, 10, 81, 'STANDARD', 18, 85, 3, 'හිනැහෙන්නේ මන්', 'Outro', 'Ranindu', 'Cm | Ab | Bb | Gm', '', '92.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1787, 4, 9, 1, 1, 10, 82, 'STANDARD', 18, 86, 3, 'හිනැහෙන්නේ මන්', 'Outro', 'Ranindu', 'Fm | Gm | Ab | Bb', '', '94.1', NULL, '2026-11-09 19:04:53', '2026-11-09 22:34:45'),
(1788, 4, 9, 1, 1, 10, 73, 'STANDARD', 18, NULL, 3, 'හිනැහෙන්නේ මන්', 'Outro', 'Ranindu', '', 'OUTRO', '79.3', NULL, '2026-11-09 19:06:09', '2026-11-09 22:34:45'),
(1789, 4, 9, 1, 1, 10, 83, 'STANDARD', 18, NULL, 3, 'හිනැහෙන්නේ මන්', 'Outro', 'Ranindu', '', 'END', '95.3', NULL, '2026-11-09 19:09:56', '2026-11-09 22:34:45'),
(1790, 4, 9, 1, 1, 10, 78, 'STANDARD', 18, NULL, 3, 'හිනැහෙන්නේ මන්', 'Outro', 'Ranindu', '', 'INSTRUMENTAL', '87.3', NULL, '2026-11-09 19:14:08', '2026-11-09 22:34:45'),
(1791, 4, 9, 1, 1, 1, 1, 'STANDARD', 5, NULL, 3, 'හිනැහෙන්නේ මන්', 'Intro', 'Ranindu', '', 'START', '2.1', NULL, '2026-11-09 22:34:45', '2026-11-09 22:34:45');

-- --------------------------------------------------------

--
-- Table structure for table `session_setlists`
--

CREATE TABLE `session_setlists` (
  `session_setlist_id` int(11) NOT NULL,
  `session_id` int(11) NOT NULL,
  `setlist_id` int(11) NOT NULL,
  `set_order` int(11) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `session_setlists`
--

INSERT INTO `session_setlists` (`session_setlist_id`, `session_id`, `setlist_id`, `set_order`) VALUES
(9, 4, 1, 1);

-- --------------------------------------------------------

--
-- Table structure for table `setlists`
--

CREATE TABLE `setlists` (
  `setlist_id` int(11) NOT NULL,
  `setlist_name` varchar(255) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `setlists`
--

INSERT INTO `setlists` (`setlist_id`, `setlist_name`) VALUES
(1, 'හිනැහෙන්නේ මන් Full Song'),
(2, 'රන්වන් මල්දම් Full Song');

-- --------------------------------------------------------

--
-- Table structure for table `setlists_custom_arrangements`
--

CREATE TABLE `setlists_custom_arrangements` (
  `ca_id` int(11) NOT NULL,
  `setlist_id` int(11) NOT NULL,
  `song_id` int(11) DEFAULT NULL,
  `ca_name` varchar(255) NOT NULL,
  `arrangement_type` enum('TRANSITION','IN_SONG_CUSTOM') NOT NULL DEFAULT 'IN_SONG_CUSTOM',
  `sequence_order` int(11) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `setlist_items`
--

CREATE TABLE `setlist_items` (
  `item_id` int(11) NOT NULL,
  `setlist_id` int(11) NOT NULL,
  `section_id` int(11) NOT NULL,
  `sequence_order` int(11) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `setlist_items`
--

INSERT INTO `setlist_items` (`item_id`, `setlist_id`, `section_id`, `sequence_order`) VALUES
(3, 1, 5, 1),
(4, 1, 4, 2),
(5, 1, 6, 3),
(6, 1, 8, 7),
(8, 1, 9, 6),
(9, 2, 10, 1),
(10, 2, 11, 2),
(11, 2, 11, 3),
(12, 2, 12, 4),
(13, 2, 13, 5),
(14, 2, 14, 6),
(16, 2, 15, 9),
(17, 2, 12, 10),
(18, 2, 16, 7),
(19, 2, 17, 8),
(20, 1, 4, 4),
(21, 1, 4, 5),
(22, 1, 4, 8),
(23, 1, 4, 9),
(24, 1, 18, 10);

-- --------------------------------------------------------

--
-- Table structure for table `songs`
--

CREATE TABLE `songs` (
  `song_id` int(11) NOT NULL,
  `title` varchar(255) NOT NULL,
  `artist` varchar(255) DEFAULT 'Unknown',
  `default_bpm` int(11) NOT NULL,
  `default_key` varchar(10) NOT NULL,
  `time_signature` varchar(5) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `songs`
--

INSERT INTO `songs` (`song_id`, `title`, `artist`, `default_bpm`, `default_key`, `time_signature`) VALUES
(3, 'හිනැහෙන්නේ මන්', 'Ranindu', 95, 'Cm', '4/4'),
(5, 'රන්වන් මල්දම්', 'Centigradz', 96, 'Dm', '4/4');

-- --------------------------------------------------------

--
-- Table structure for table `song_sequences`
--

CREATE TABLE `song_sequences` (
  `sequence_id` int(11) NOT NULL,
  `song_id` int(11) NOT NULL,
  `section_type` varchar(50) NOT NULL,
  `sequence_number` int(100) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `song_sequences`
--

INSERT INTO `song_sequences` (`sequence_id`, `song_id`, `section_type`, `sequence_number`) VALUES
(4, 3, 'Chorus', 2),
(5, 3, 'Intro', 1),
(6, 3, 'Verse 1', 3),
(8, 3, 'Verse 2', 4),
(9, 3, 'Interlude', 3),
(10, 5, 'Intro', 1),
(11, 5, 'Pre-Chorus', 2),
(12, 5, 'Chorus', 3),
(13, 5, 'Bridge', 4),
(14, 5, 'Verse', 5),
(15, 5, 'Rap', 6),
(16, 5, 'Verse 2', 5),
(17, 5, 'Interlude', 5),
(18, 3, 'Outro', 5);

--
-- Indexes for dumped tables
--

--
-- Indexes for table `admins`
--
ALTER TABLE `admins`
  ADD PRIMARY KEY (`admin_id`),
  ADD UNIQUE KEY `username` (`username`);

--
-- Indexes for table `band_members`
--
ALTER TABLE `band_members`
  ADD PRIMARY KEY (`member_id`);

--
-- Indexes for table `custom_arrangement_lines`
--
ALTER TABLE `custom_arrangement_lines`
  ADD PRIMARY KEY (`line_id`),
  ADD KEY `ca_id` (`ca_id`);

--
-- Indexes for table `section_lines`
--
ALTER TABLE `section_lines`
  ADD PRIMARY KEY (`line_id`),
  ADD KEY `sequence_id` (`sequence_id`);

--
-- Indexes for table `sessions`
--
ALTER TABLE `sessions`
  ADD PRIMARY KEY (`session_id`);

--
-- Indexes for table `session_items`
--
ALTER TABLE `session_items`
  ADD PRIMARY KEY (`session_item_id`),
  ADD KEY `session_id` (`session_id`);

--
-- Indexes for table `session_lines`
--
ALTER TABLE `session_lines`
  ADD PRIMARY KEY (`session_line_id`),
  ADD KEY `idx_sl_session` (`session_id`),
  ADD KEY `idx_sl_session_setlist` (`session_setlist_id`),
  ADD KEY `idx_sl_setlist` (`setlist_id`),
  ADD KEY `idx_sl_order` (`session_id`,`line_order`);

--
-- Indexes for table `session_setlists`
--
ALTER TABLE `session_setlists`
  ADD PRIMARY KEY (`session_setlist_id`),
  ADD KEY `fk_ss_session` (`session_id`),
  ADD KEY `fk_ss_setlist` (`setlist_id`);

--
-- Indexes for table `setlists`
--
ALTER TABLE `setlists`
  ADD PRIMARY KEY (`setlist_id`);

--
-- Indexes for table `setlists_custom_arrangements`
--
ALTER TABLE `setlists_custom_arrangements`
  ADD PRIMARY KEY (`ca_id`),
  ADD KEY `fk_sca_setlist` (`setlist_id`),
  ADD KEY `fk_sca_song` (`song_id`);

--
-- Indexes for table `setlist_items`
--
ALTER TABLE `setlist_items`
  ADD PRIMARY KEY (`item_id`),
  ADD KEY `setlist_id` (`setlist_id`),
  ADD KEY `section_id` (`section_id`);

--
-- Indexes for table `songs`
--
ALTER TABLE `songs`
  ADD PRIMARY KEY (`song_id`);

--
-- Indexes for table `song_sequences`
--
ALTER TABLE `song_sequences`
  ADD PRIMARY KEY (`sequence_id`),
  ADD KEY `song_id` (`song_id`);

--
-- AUTO_INCREMENT for dumped tables
--

--
-- AUTO_INCREMENT for table `admins`
--
ALTER TABLE `admins`
  MODIFY `admin_id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=3;

--
-- AUTO_INCREMENT for table `band_members`
--
ALTER TABLE `band_members`
  MODIFY `member_id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=12;

--
-- AUTO_INCREMENT for table `custom_arrangement_lines`
--
ALTER TABLE `custom_arrangement_lines`
  MODIFY `line_id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=62;

--
-- AUTO_INCREMENT for table `section_lines`
--
ALTER TABLE `section_lines`
  MODIFY `line_id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=87;

--
-- AUTO_INCREMENT for table `sessions`
--
ALTER TABLE `sessions`
  MODIFY `session_id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=5;

--
-- AUTO_INCREMENT for table `session_items`
--
ALTER TABLE `session_items`
  MODIFY `session_item_id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `session_lines`
--
ALTER TABLE `session_lines`
  MODIFY `session_line_id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=1792;

--
-- AUTO_INCREMENT for table `session_setlists`
--
ALTER TABLE `session_setlists`
  MODIFY `session_setlist_id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=10;

--
-- AUTO_INCREMENT for table `setlists`
--
ALTER TABLE `setlists`
  MODIFY `setlist_id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=3;

--
-- AUTO_INCREMENT for table `setlists_custom_arrangements`
--
ALTER TABLE `setlists_custom_arrangements`
  MODIFY `ca_id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=35;

--
-- AUTO_INCREMENT for table `setlist_items`
--
ALTER TABLE `setlist_items`
  MODIFY `item_id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=25;

--
-- AUTO_INCREMENT for table `songs`
--
ALTER TABLE `songs`
  MODIFY `song_id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=6;

--
-- AUTO_INCREMENT for table `song_sequences`
--
ALTER TABLE `song_sequences`
  MODIFY `sequence_id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=19;

--
-- Constraints for dumped tables
--

--
-- Constraints for table `custom_arrangement_lines`
--
ALTER TABLE `custom_arrangement_lines`
  ADD CONSTRAINT `fk_cal_arrangement` FOREIGN KEY (`ca_id`) REFERENCES `setlists_custom_arrangements` (`ca_id`) ON DELETE CASCADE ON UPDATE CASCADE;

--
-- Constraints for table `section_lines`
--
ALTER TABLE `section_lines`
  ADD CONSTRAINT `fk_section_sequence` FOREIGN KEY (`sequence_id`) REFERENCES `song_sequences` (`sequence_id`) ON DELETE CASCADE ON UPDATE CASCADE;

--
-- Constraints for table `session_items`
--
ALTER TABLE `session_items`
  ADD CONSTRAINT `session_items_ibfk_1` FOREIGN KEY (`session_id`) REFERENCES `sessions` (`session_id`) ON DELETE CASCADE;

--
-- Constraints for table `session_lines`
--
ALTER TABLE `session_lines`
  ADD CONSTRAINT `fk_sl_session` FOREIGN KEY (`session_id`) REFERENCES `sessions` (`session_id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_sl_session_setlist` FOREIGN KEY (`session_setlist_id`) REFERENCES `session_setlists` (`session_setlist_id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_sl_setlist` FOREIGN KEY (`setlist_id`) REFERENCES `setlists` (`setlist_id`) ON DELETE CASCADE;

--
-- Constraints for table `session_setlists`
--
ALTER TABLE `session_setlists`
  ADD CONSTRAINT `fk_ss_session` FOREIGN KEY (`session_id`) REFERENCES `sessions` (`session_id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_ss_setlist` FOREIGN KEY (`setlist_id`) REFERENCES `setlists` (`setlist_id`) ON DELETE CASCADE;

--
-- Constraints for table `setlists_custom_arrangements`
--
ALTER TABLE `setlists_custom_arrangements`
  ADD CONSTRAINT `fk_sca_setlist` FOREIGN KEY (`setlist_id`) REFERENCES `setlists` (`setlist_id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_sca_song` FOREIGN KEY (`song_id`) REFERENCES `songs` (`song_id`) ON DELETE SET NULL;

--
-- Constraints for table `setlist_items`
--
ALTER TABLE `setlist_items`
  ADD CONSTRAINT `setlist_items_ibfk_1` FOREIGN KEY (`setlist_id`) REFERENCES `setlists` (`setlist_id`) ON DELETE CASCADE,
  ADD CONSTRAINT `setlist_items_ibfk_2` FOREIGN KEY (`section_id`) REFERENCES `song_sequences` (`sequence_id`) ON DELETE CASCADE;

--
-- Constraints for table `song_sequences`
--
ALTER TABLE `song_sequences`
  ADD CONSTRAINT `song_sequences_ibfk_1` FOREIGN KEY (`song_id`) REFERENCES `songs` (`song_id`) ON DELETE CASCADE;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
