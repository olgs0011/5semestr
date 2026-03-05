import Cookies from 'js-cookie';

const API_URL = 'http://localhost:3000'; // Наш бэкенд

/**
 * Декодирует JWT-токен (из старого script.js)
 */
function parseJwt(token) {
    try {
        const base64Url = token.split('.')[1];
        const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
        const jsonPayload = decodeURIComponent(
            atob(base64)
                .split('')
                .map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
                .join('')
        );
        return JSON.parse(jsonPayload);
    } catch (e) {
        console.error('Ошибка декодирования JWT:', e);
        return null;
    }
}

/**
 * Обертка для fetch, которая добавляет токен авторизации
 * и обрабатывает базовые ошибки.
 */
export async function apiFetch(endpoint, options = {}) {
    const accessToken = Cookies.get('accessToken');

    const headers = {
        'Content-Type': 'application/json',
        ...options.headers,
    };

    if (accessToken) {
        headers['Authorization'] = `Bearer ${accessToken}`;
    }

    try {
        const response = await fetch(`${API_URL}${endpoint}`, {
            ...options,
            headers,
        });

        if (response.status === 401) {
            // Токен истек или невалиден
            Cookies.remove('accessToken');
            Cookies.remove('refreshToken');
            window.location.reload(); // Перезагружаем страницу, App.jsx вернет нас на /login
            return Promise.reject(new Error('unauthorized'));
        }

        if (!response.ok) {
            const errorData = await response.json().catch(() => ({ error: 'unknown_error' }));
            console.error('Ошибка API:', response.status, errorData);
            return Promise.reject(errorData);
        }

        if (response.status === 204) { // No Content
            return null;
        }

        return response.json();

    } catch (err) {
        console.error('Сетевая ошибка или ошибка fetch:', err);
        return Promise.reject(err);
    }
}


// --- Функции API ---

export async function loginApi(login, password) {
    const data = await apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ login, password }),
    });
    
    // Сохраняем токены в Cookies (вместо localStorage)
    Cookies.set('accessToken', data.access, { expires: 1/24 }); // 1 час
    Cookies.set('refreshToken', data.refresh, { expires: 14 }); // 14 дней

    const decoded = parseJwt(data.access);
    
    // Возвращаем базовые данные пользователя
    return {
        id: decoded.sub,
        role: decoded.role,
        jti: data.jti,
    };
}

export async function logoutApi(jti) {
    try {
        await apiFetch('/auth/logout', {
            method: 'POST',
            body: JSON.stringify({ jti }),
        });
    } catch (error) {
        console.error('Ошибка при выходе (токен мог уже истечь):', error);
    }
    // В любом случае чистим куки
    Cookies.remove('accessToken');
    Cookies.remove('refreshToken');
}

// --- API Задач ---
export const getTasksApi = () => apiFetch('/tasks');
export const createTaskApi = (taskData) => apiFetch('/tasks', { method: 'POST', body: JSON.stringify(taskData) });
export const updateTaskApi = (id, taskData) => apiFetch(`/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(taskData) });
export const deleteTaskApi = (id) => apiFetch(`/tasks/${id}`, { method: 'DELETE' });

// --- API Сотрудников ---
export const getEmployeesApi = () => apiFetch('/users');
export const createEmployeeApi = (employeeData) => apiFetch('/users', { method: 'POST', body: JSON.stringify(employeeData) });