/**
 * Dummy helpers and tasks for testing the app with a populated marketplace.
 *
 * Everything here must be recognisable as invented, because visitors can see it
 * while the "show test accounts" switch is on: names start with "Test", the
 * profile text says it is not a real person, and there are no reviews or
 * completed jobs. The addresses use the reserved .invalid domain, so no mail can
 * be sent to them (MailService skips it) and nobody can sign in as one.
 *
 * Ids are fixed, so running it again puts the same rows back in their original
 * state with fresh task dates; it never adds a second set.
 */
const pool = require('../db/pool');

const BIO = 'Testprofil: keine echte Person.';

// Around Oberkrämer, roughly 1 to 30 km out. One per app category
// (frontend model/ServiceConstants.js).
const HELPERS = [
    // id, name, category, €/h, years, languages, availability, city, postcode, lat, lng
    ['DUMMY_H01', 'Lena',   'Cleaning',   18, 4,  'DE, EN', 'weekdays,morning',    'Oberkrämer',      '16727', 52.7170, 13.1000],
    ['DUMMY_H02', 'Jonas',  'Gardening',  20, 6,  'DE',     'weekends,afternoon',  'Oberkrämer',      '16727', 52.6800, 13.1450],
    ['DUMMY_H03', 'Murat',  'Handyman',   28, 10, 'DE, TR', 'all_day',             'Velten',          '16727', 52.6830, 13.1790],
    ['DUMMY_H04', 'Sabine', 'Elder Care', 22, 8,  'DE',     'weekdays,afternoon',  'Kremmen',         '16766', 52.7650, 13.0290],
    ['DUMMY_H05', 'Mia',    'Nanny',      17, 3,  'DE, EN', 'evening,weekends',    'Leegebruch',      '16767', 52.7220, 13.1930],
    ['DUMMY_H06', 'Paul',   'Pet Care',   14, 2,  'DE',     'morning,evening',     'Hennigsdorf',     '16761', 52.6370, 13.2040],
    ['DUMMY_H07', 'Omar',   'Transport',  25, 5,  'DE, AR', 'all_day',             'Oranienburg',     '16515', 52.7550, 13.2420],
    ['DUMMY_H08', 'Clara',  'Groceries',  13, 1,  'DE, EN', 'weekdays,afternoon',  'Hohen Neuendorf', '16540', 52.6720, 13.2830],
    ['DUMMY_H09', 'Elif',   'Cooking',    21, 7,  'DE, TR', 'evening',             'Falkensee',       '14612', 52.5600, 13.0920],
    ['DUMMY_H10', 'Tim',    'Moving',     24, 5,  'DE',     'weekends,all_day',    'Nauen',           '14641', 52.6070, 12.8780],
    ['DUMMY_H11', 'Nora',   'Tutoring',   26, 4,  'DE, EN', 'weekdays,evening',    'Berlin',          '13353', 52.5420, 13.3490],
    ['DUMMY_H12', 'Felix',  'Other',      15, 2,  'DE',     'weekends',            'Berlin',          '10115', 52.5320, 13.3840],
];

const TASKS = [
    // id, poster, title, description, category, €, days ahead, location, lat, lng
    ['DUMMY_T01', 'DUMMY_H05', 'Regal aufbauen (Test)',        'Testaufgabe: zwei Regale im Flur aufbauen.',         'Handyman',  40, 2, 'Oberkrämer',  52.7100, 13.1100],
    ['DUMMY_T02', 'DUMMY_H04', 'Rasen mähen (Test)',           'Testaufgabe: etwa 200 m² Rasen, Mäher ist da.',      'Gardening', 35, 4, 'Velten',      52.6850, 13.1750],
    ['DUMMY_T03', 'DUMMY_H08', 'Hund ausführen (Test)',        'Testaufgabe: eine Stunde mit einem ruhigen Hund.',   'Pet Care',  15, 6, 'Hennigsdorf', 52.6390, 13.2060],
    ['DUMMY_T04', 'DUMMY_H11', 'Nachhilfe in Mathe (Test)',    'Testaufgabe: 8. Klasse, einmal pro Woche.',          'Tutoring',  25, 9, 'Oranienburg', 52.7530, 13.2400],
];

function helperRows() {
    return HELPERS.map(([id, name, category, rate, years, languages, availability, city, pincode, lat, lng]) => ({
        id, name: `Test ${name}`, email: `${id.toLowerCase().replace('_', '-')}@test.invalid`,
        role: 'Provider', status: 'Active', provider: 'Email', onboarded: 1, is_test: 1,
        bio: BIO, service_categories: category, rate, years, languages, availability,
        city, state: city === 'Berlin' ? 'Berlin' : 'Brandenburg', country: 'DE', pincode, lat, lng
    }));
}

async function createDummies() {
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        // Counted up front: affectedRows cannot tell "inserted" from "unchanged".
        const missing = async (table, ids) => {
            const [rows] = await conn.query(`SELECT id FROM ${table} WHERE id IN (?)`, [ids]);
            return ids.length - rows.length;
        };
        const helpers = await missing('users', HELPERS.map(h => h[0]));
        const tasks   = await missing('tasks', TASKS.map(t => t[0]));
        for (const row of helperRows()) {
            const cols = Object.keys(row);
            await conn.execute(
                `INSERT INTO users (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})
                 ON DUPLICATE KEY UPDATE ${cols.slice(1).map(c => `${c} = VALUES(${c})`).join(', ')}`,
                Object.values(row));
        }
        for (const [id, poster, title, description, category, budget, days, location, lat, lng] of TASKS) {
            await conn.execute(
                `INSERT INTO tasks (id, poster_id, title, description, category, budget, task_date, location, lat, lng, status)
                 VALUES (?, ?, ?, ?, ?, ?, DATE_ADD(CURDATE(), INTERVAL ? DAY), ?, ?, ?, 'open')
                 ON DUPLICATE KEY UPDATE title = VALUES(title), description = VALUES(description),
                     category = VALUES(category), budget = VALUES(budget), task_date = VALUES(task_date),
                     location = VALUES(location), lat = VALUES(lat), lng = VALUES(lng),
                     status = 'open', assigned_provider_id = NULL, created_at = CURRENT_TIMESTAMP`,
                [id, poster, title, description, category, budget, days, location, lat, lng]);
        }
        await conn.commit();
        return { helpers, tasks };
    } catch (e) {
        await conn.rollback();
        throw e;
    } finally {
        conn.release();
    }
}

module.exports = { createDummies, helperRows, TASKS };
