const newId = require('./newId');
const pool = require('../db/pool');
const { photoUrl } = require('./photoUrl');
const { taskForViewer, approxCoord } = require('./privacy');
const { isBlocked, blockExclusion } = require('../middleware/auth');
const { berlinNow } = require('./bookingRules');
const { createAndPush } = require('./NotificationService');

/** The day of the task has gone by (German time) and it is still not done. */
const OVERDUE = alias => `(${alias}.status IN ('open', 'assigned') AND ${alias}.task_date IS NOT NULL AND ${alias}.task_date < ?)`;

async function createTask({ poster_id, title, description, category, budget, task_date, location, lat, lng }) {
    if (!poster_id || !title || !category) {
        const err = new Error('poster_id, title, and category are required');
        err.statusCode = 400;
        throw err;
    }

    // DB-backed rate limit: max 3 tasks per hour (survives server restarts)
    const [[{ recentCount }]] = await pool.query(
        'SELECT COUNT(*) AS recentCount FROM tasks WHERE poster_id = ? AND created_at > DATE_SUB(NOW(), INTERVAL 1 HOUR)',
        [poster_id]
    );
    if (recentCount >= 3) {
        const err = new Error('You can only post 3 tasks per hour. Please try again later.');
        err.statusCode = 429;
        err.code = 'task_limit';
        throw err;
    }

    const [[dup]] = await pool.query(
        'SELECT id FROM tasks WHERE poster_id = ? AND title = ? AND created_at > DATE_SUB(NOW(), INTERVAL 1 HOUR)',
        [poster_id, title]
    );
    if (dup) {
        const err = new Error('A task with this title was already posted recently.');
        err.statusCode = 400;
        err.code = 'task_duplicate';
        throw err;
    }

    const id = newId('T');
    await pool.execute(
        'INSERT INTO tasks (id, poster_id, title, description, category, budget, task_date, location, lat, lng) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [id, poster_id, title, description || null, category, budget || null, task_date || null, location || null, approxCoord(lat || null), approxCoord(lng || null)]
    );
    return { taskId: id };
}

async function listTasks({ category, status, poster_id, search, assigned }, viewerId) {
    let sql = `SELECT t.*, u.name AS poster_name, u.avatar AS poster_avatar,
                      (SELECT COUNT(*) FROM task_applications ta WHERE ta.task_id = t.id) AS application_count
               FROM tasks t
               LEFT JOIN users u ON u.id = t.poster_id
               WHERE 1=1`;
    const params = [];
    if (category) { sql += ' AND t.category = ?'; params.push(category); }
    if (status)   { sql += ' AND t.status = ?';   params.push(status); }
    if (poster_id){ sql += ' AND t.poster_id = ?'; params.push(poster_id); }
    // The tasks the viewer was picked for. Only ever their own, never another person's.
    if (assigned === 'me') { sql += ' AND t.assigned_provider_id = ?'; params.push(viewerId || ''); }
    if (search)   { sql += ' AND (t.title LIKE ? OR t.description LIKE ? OR t.location LIKE ?)'; params.push(`%${search}%`, `%${search}%`, `%${search}%`); }
    // Nobody can help with a task whose day is over. Its owner still gets it in
    // "My tasks" (poster_id is themselves), and so does the helper it was given to.
    if (!viewerId || String(poster_id) !== String(viewerId)) {
        sql += ` AND (NOT ${OVERDUE('t')} OR t.assigned_provider_id = ?)`;
        params.push(berlinNow().day, viewerId || '');
    }
    // Tasks from people blocked either way do not appear in the feed.
    const excl = blockExclusion('t.poster_id', viewerId);
    sql += excl.sql; params.push(...excl.params);
    // Nor do tasks from test/dummy accounts while the admin switch is off.
    const hidden = await require('./SettingsService').hiddenTestFilter('t.poster_id', viewerId);
    sql += hidden.sql; params.push(...hidden.params);
    sql += ' ORDER BY t.created_at DESC LIMIT 200';

    const [rows] = await pool.query(sql, params);
    return rows.map(t => ({
        ...taskForViewer(t, viewerId),
        poster_avatar: photoUrl(t.poster_avatar)
    }));
}

async function getTask(taskId, viewerId) {
    const [[task]] = await pool.query(
        `SELECT t.*, u.name AS poster_name, u.avatar AS poster_avatar
         FROM tasks t LEFT JOIN users u ON u.id = t.poster_id WHERE t.id = ?`,
        [taskId]
    );
    if (!task) {
        const err = new Error('Task not found');
        err.statusCode = 404;
        throw err;
    }

    const [applications] = await pool.query(
        `SELECT ta.*, u.name AS provider_name, u.avatar AS provider_avatar, u.rating AS provider_rating
         FROM task_applications ta LEFT JOIN users u ON u.id = ta.provider_id
         WHERE ta.task_id = ? ORDER BY ta.created_at DESC`,
        [taskId]
    );

    task.poster_avatar = photoUrl(task.poster_avatar);
    applications.forEach(a => {
        a.provider_avatar = photoUrl(a.provider_avatar);
    });
    // Who applied, and what they wrote, is for the poster. A helper gets their own application.
    const bPoster = !!viewerId && String(task.poster_id) === String(viewerId);
    return {
        task: taskForViewer(task, viewerId),
        applications: bPoster ? applications : applications.filter(a => String(a.provider_id) === String(viewerId))
    };
}

async function applyToTask(taskId, provider_id, message) {
    if (!provider_id) {
        const err = new Error('provider_id required');
        err.statusCode = 400;
        throw err;
    }

    // The code lets the app say why in the user's language.
    const refuse = (statusCode, code, message) => Object.assign(new Error(message), { statusCode, code });
    const [[taskCheck]] = await pool.query('SELECT poster_id, status FROM tasks WHERE id = ?', [taskId]);
    if (!taskCheck) throw refuse(404, 'task_missing', 'Task not found');
    if (String(taskCheck.poster_id) === String(provider_id)) throw refuse(400, 'task_own', 'You cannot apply to your own task');
    if (taskCheck.status !== 'open') throw refuse(409, 'task_not_open', 'This task is no longer open');
    if (await isBlocked(provider_id, taskCheck.poster_id)) {
        const err = new Error('Cannot apply to this task');
        err.statusCode = 403;
        throw err;
    }

    const [dup] = await pool.query('SELECT id FROM task_applications WHERE task_id = ? AND provider_id = ?', [taskId, provider_id]);
    if (dup.length > 0) throw refuse(400, 'task_applied', 'Already applied to this task');

    const id = newId('TA');
    await pool.execute('INSERT INTO task_applications (id, task_id, provider_id, message) VALUES (?, ?, ?, ?)', [id, taskId, provider_id, message || null]);

    const [[task]] = await pool.query('SELECT poster_id, title FROM tasks WHERE id = ?', [taskId]);
    const [[provider]] = await pool.query('SELECT name FROM users WHERE id = ?', [provider_id]);
    if (task) {
        await pool.execute(
            'INSERT INTO notifications (user_id, type, title, message) VALUES (?, ?, ?, ?)',
            [task.poster_id, 'task_application', `📋 New applicant for "${task.title}"`, `${provider?.name || 'Someone'} wants to help with your task.`]
        );
    }
    return { applicationId: id };
}

async function assignTask(taskId, provider_id) {
    if (!provider_id) {
        const err = new Error('provider_id required');
        err.statusCode = 400;
        throw err;
    }
    await pool.execute('UPDATE tasks SET assigned_provider_id = ?, status = ? WHERE id = ?', [provider_id, 'assigned', taskId]);
    await pool.execute('UPDATE task_applications SET status = ? WHERE task_id = ? AND provider_id = ?', ['accepted', taskId, provider_id]);
    await pool.execute('UPDATE task_applications SET status = ? WHERE task_id = ? AND provider_id != ?', ['rejected', taskId, provider_id]);

    const [[task]] = await pool.query('SELECT title FROM tasks WHERE id = ?', [taskId]);
    await pool.execute(
        'INSERT INTO notifications (user_id, type, title, message) VALUES (?, ?, ?, ?)',
        [provider_id, 'task_assigned', `✅ You've been assigned!`, `You were selected for the task "${task?.title || ''}".`]
    );
}

async function updateStatus(taskId, status) {
    if (!['open', 'assigned', 'completed'].includes(status)) {
        const err = new Error('Invalid status');
        err.statusCode = 400;
        throw err;
    }
    await pool.execute('UPDATE tasks SET status = ? WHERE id = ?', [status, taskId]);
}

/** A new day for a task that is not done yet, e.g. one nobody could help with in time. */
async function changeDate(taskId, task_date) {
    const [[task]] = await pool.query('SELECT title, status, assigned_provider_id FROM tasks WHERE id = ?', [taskId]);
    if (!task) throw Object.assign(new Error('Task not found'), { statusCode: 404 });
    if (task.status === 'completed') {
        throw Object.assign(new Error('This task is already done.'), { statusCode: 409, code: 'task_closed' });
    }
    if (task_date < berlinNow().day) {
        throw Object.assign(new Error('This date has already passed.'), { statusCode: 409, code: 'in_past' });
    }
    await pool.execute('UPDATE tasks SET task_date = ? WHERE id = ?', [task_date, taskId]);
    // Somebody has agreed to come on the old day.
    if (task.status === 'assigned' && task.assigned_provider_id) {
        await createAndPush(task.assigned_provider_id, 'task_date_changed', 'A task has a new date',
            `"${task.title}" is now on ${task_date}.`);
    }
}

async function deleteTask(taskId, user_id) {
    if (!user_id) {
        const err = new Error('user_id required');
        err.statusCode = 400;
        throw err;
    }
    const [[task]] = await pool.query('SELECT poster_id FROM tasks WHERE id = ?', [taskId]);
    if (!task) {
        const err = new Error('Task not found');
        err.statusCode = 404;
        throw err;
    }
    if (task.poster_id !== user_id) {
        const err = new Error('Only the poster can delete this task');
        err.statusCode = 403;
        throw err;
    }
    await pool.execute('DELETE FROM task_applications WHERE task_id = ?', [taskId]);
    await pool.execute('DELETE FROM tasks WHERE id = ?', [taskId]);
}

module.exports = { OVERDUE, createTask, listTasks, getTask, applyToTask, assignTask, updateStatus, changeDate, deleteTask };
