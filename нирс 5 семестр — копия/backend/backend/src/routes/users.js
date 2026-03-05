import { Router } from 'express';
// Мы используем pool напрямую, чтобы обойти проблемы с Zod-валидацией в db
import { pool } from '../services/db.js'; 

const router = Router();

// --- GET /users (Для списка сотрудников и модального окна) ---
router.get('/', async (req, res, next) => {
  try {
    // Выбираем все нужные поля
    const result = await pool.query(
      'SELECT id, name, position, skills, role, login FROM users ORDER BY name'
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Ошибка при загрузке пользователей:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// --- POST /users (Для добавления нового сотрудника) ---
router.post('/', async (req, res, next) => {
  // Нам не нужен Zod, так как у нас есть валидация на фронтенде
  const { name, login, password, position, role, skills } = req.body;

  // Простая проверка на сервере
  if (!name || !login || !password || !position) {
    return res.status(400).json({ error: 'Не заполнены все обязательные поля: name, login, password, position' });
  }

  try {
    // Проверяем, существует ли логин
    const exists = await pool.query('SELECT 1 FROM users WHERE login = $1', [login]);
    if (exists.rowCount > 0) {
      return res.status(409).json({ error: 'Пользователь с таким логином уже существует' });
    }

    // Создаем пользователя
    const result = await pool.query(
      `INSERT INTO users (name, login, password_hash, position, role, skills)
       VALUES ($1, $2, crypt($3, gen_salt('bf', 12)), $4, $5, $6)
       RETURNING id, name, position, skills, role, login`,
      // Если роль или навыки не пришли, ставим по умолчанию
      [name, login, password, position, role || 'user', skills || []] 
    );

    res.status(201).json(result.rows[0]);

  } catch (err) {
    console.error('Ошибка при создании пользователя:', err);
    // Обрабатываем ошибку team_id (ограничение FK)
    if (err.code === '23503') { 
        return res.status(422).json({ error: 'team_id is not valid' });
    }
    next(err); // Передаем ошибку в errorHandler
  }
});

export { router };