// ======================================================
// 			 API и Глобальное Состояние
// ======================================================

const API_URL = 'http://localhost:3000'; // URL вашего бэкенда

// Глобальное состояние приложения
const globalState = {
    user: null,         // Декодированные данные из токена (id, name, role)
    accessToken: null,  // Сам JWT токен доступа
    refreshToken: null, // Токен для обновления
    jti: null,          // ID токена (для logout)
    tasks: [],          // Задачи (теперь загружаются с сервера)
    employees: []       // Сотрудники (теперь загружаются с сервера)
};

// Mock-данные (теперь пустые, т.к. загружаются с сервера)
let tasks = []; 
const employees = []; // Удален mock-массив!

let currentFilter = 'all';
let currentView = 'tasks';

// ======================================================
// 			 Получение Элементов DOM
// ======================================================
const loginPage = document.getElementById('loginPage');
const appContainer = document.getElementById('appContainer');
const loginBtn = document.getElementById('loginBtn');
const loginError = document.getElementById('loginError');
const logoutBtn = document.getElementById('logoutBtn');
const usernameInput = document.getElementById('username');
const passwordInput = document.getElementById('password');
const searchInput = document.getElementById('searchInput');
const addTaskBtn = document.getElementById('addTaskBtn');
const addTaskMenu = document.getElementById('addTaskMenu');
const addTaskModal = document.getElementById('addTaskModal');
const saveTaskBtn = document.getElementById('saveTaskBtn');
const contentArea = document.getElementById('contentArea');
const userAvatar = document.getElementById('userAvatar');
const userName = document.getElementById('userName');
const userRole = document.getElementById('userRole');
const employeesModal = document.getElementById('employeesModal');
const employeesGrid = document.getElementById('employeesGrid');
const employeesMenu = document.getElementById('employeesMenu');
const analyticsMenu = document.getElementById('analyticsMenu');
const mainMenu = document.getElementById('mainMenu');
const pageTitle = document.getElementById('pageTitle');
const actionButtons = document.getElementById('actionButtons');
const taskAssignee = document.getElementById('taskAssignee');
const assigneeGroup = document.getElementById('assigneeGroup');

// Новые элементы для добавления сотрудника
const addEmployeeModal = document.getElementById('addEmployeeModal');
const showAddEmployeeModalBtn = document.getElementById('showAddEmployeeModalBtn');
const saveEmployeeBtn = document.getElementById('saveEmployeeBtn');
const employeeNameInput = document.getElementById('employeeName');
const employeeLoginInput = document.getElementById('employeeLogin');
const employeePasswordInput = document.getElementById('employeePassword');
const employeePositionInput = document.getElementById('employeePosition');
const employeeRoleSelect = document.getElementById('employeeRole');
const employeeSkillsInput = document.getElementById('employeeSkills');
const employeeError = document.getElementById('employeeError');


// ======================================================
// 			 		API Хелперы
// ======================================================

/**
 * Обертка для fetch, которая добавляет токен авторизации
 * и обрабатывает базовые ошибки.
 */
async function apiFetch(endpoint, options = {}) {
    const headers = {
        'Content-Type': 'application/json',
        ...options.headers,
    };

    if (globalState.accessToken) {
        headers['Authorization'] = `Bearer ${globalState.accessToken}`;
    }

    try {
        const response = await fetch(`${API_URL}${endpoint}`, {
            ...options,
            headers,
        });

        if (response.status === 401) {
            // Токен истек или невалиден
            console.error('Ошибка авторизации (401). Попытка обновления токена...');
            // TODO: Добавить логику обновления токена (refresh token)
            // А пока просто разлогиниваем
            handleLogout();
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
        loginError.textContent = 'Ошибка сети. Сервер недоступен.';
        loginError.style.display = 'block';
        return Promise.reject(err);
    }
}

/**
 * Декодирует JWT-токен (простая base64-расшифровка)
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

// ======================================================
// 			 	Логика Аутентификации
// ======================================================

/**
 * Инициализация: Проверяем localStorage на наличие токенов
 */
function initAuth() {
    const accessToken = localStorage.getItem('accessToken');
    const refreshToken = localStorage.getItem('refreshToken');

    if (accessToken && refreshToken) {
        const decodedAccess = parseJwt(accessToken); // { sub, role, ... }
        const decodedRefresh = parseJwt(refreshToken); // { sub, jti, ... }
        
        // Проверяем, не истек ли токен (простая проверка)
        if (decodedAccess && decodedAccess.exp * 1000 > Date.now()) {
            // Восстанавливаем состояние
            globalState.accessToken = accessToken;
            globalState.refreshToken = refreshToken;
            
            globalState.jti = decodedRefresh ? decodedRefresh.jti : null; // 1. JTI из refresh токена

            // Убираем зависимость от 'employees' при старте
            globalState.user = {
                id: decodedAccess.sub,
                name: "Загрузка...", // Временная заглушка
                role: decodedAccess.role,
                avatar: "..." // Временная заглушка
            };
            
            // Показываем приложение
            showApp();
        } else {
            // Токен истек, нужно обновить
            // TODO: Добавить логику /auth/refresh
            console.log('Токен истек, требуется вход.');
            localStorage.clear();
        }
    }
}

/**
 * Вход в систему
 */
async function handleLogin() {
    const login = usernameInput.value;
    const password = passwordInput.value;

    if (!login || !password) {
        loginError.textContent = 'Введите логин и пароль.';
        loginError.style.display = 'block';
        return;
    }

    loginError.style.display = 'none';

    try {
        const data = await apiFetch('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ login, password }),
        });
    
        console.log('Ответ от сервера:', data);

        // Сохраняем токены (используем "access" и "refresh")
        localStorage.setItem('accessToken', data.access);
        localStorage.setItem('refreshToken', data.refresh);

        // Декодируем access-токен, чтобы получить ID и РОЛЬ
        const decoded = parseJwt(data.access);
        
        // Сохраняем токены в globalState (используем "access" и "refresh")
        globalState.accessToken = data.access;
        globalState.refreshToken = data.refresh;
        
        // JTI берется из корня ответа сервера (data.jti)
        globalState.jti = data.jti; 

        // Убираем зависимость от 'employees'
        globalState.user = {
            id: decoded.sub, // "1"
            name: "Загрузка...", // Временная заглушка
            role: decoded.role, // "admin"
            avatar: "..." // Временная заглушка
        };
        
        showApp();

    } catch (error) {
        if (error.error === 'invalid_credentials') {
            loginError.textContent = 'Неверный логин или пароль.';
        } else {
            console.error('Ошибка при входе:', error);
            loginError.textContent = 'Произошла ошибка. Попробуйте позже.';
        }
        loginError.style.display = 'block';
    }
}

/**
 * Выход из системы
 */
async function handleLogout() {
    try {
        // Сообщаем бэкенду, что этот refresh-токен больше не действителен
        await apiFetch('/auth/logout', {
            method: 'POST',
            body: JSON.stringify({ jti: globalState.jti }),
        });
    } catch (error) {
        console.error('Ошибка при выходе (токен мог уже истечь):', error);
    }
    
    // Очищаем все
    localStorage.clear();
    globalState.user = null;
    globalState.accessToken = null;
    globalState.refreshToken = null;
    globalState.jti = null;
    globalState.tasks = []; // Очищаем задачи
    globalState.employees = []; // Очищаем сотрудников
    
    showLogin();
}

/**
 * Загружает сотрудников с сервера
 */
async function loadEmployees() {
    try {
        const users = await apiFetch('/users');
        globalState.employees = users; // Сохраняем реальных сотрудников
        console.log('Сотрудники с сервера:', globalState.employees);
    } catch (err) {
        console.error('Не удалось загрузить сотрудников', err);
    }
}

/**
 * Загружает задачи с сервера и сохраняет их в globalState
 */
async function loadTasks() {
    try {
        // --- ИСПРАВЛЕНИЕ #1: Убрали ?status=all ---
        // Теперь мы просто запрашиваем ВСЕ задачи
        const serverTasks = await apiFetch(`/tasks`); 
        
        // Сервер присылает задачи с другими именами полей
        // Нам нужно их переименовать, чтобы фронтенд их понял
        globalState.tasks = serverTasks.map(task => ({
            id: task.id,
            title: task.title,
            description: task.description,
            deadline: task.deadline.split('T')[0], // Убираем время, оставляем дату
            importance: task.importance,
            complexity: task.complexity,
            assigned: task.assignee_name || "", // <--- ИСПОЛЬЗУЕМ ПОЛЕ assignee_name
            assignedTo: task.assignee_id || "", // ID исполнителя
            createdBy: task.created_by,
            quadrant: task.quadrant,
            completed: task.status === 'done' || task.status === 'canceled'
        }));
        
        console.log('Задачи с сервера:', globalState.tasks);
        renderTasks(currentFilter); // Теперь рендерим реальные данные

    } catch (error) {
        console.error('Ошибка при загрузке задач:', error);
        contentArea.innerHTML = '<div class="quadrant-empty">Не удалось загрузить задачи с сервера.</div>';
    }
}

// ======================================================
// 			 	Логика Отображения
// ======================================================

/**
 * (ИЗМЕНЕННАЯ ВЕРСИЯ)
 */
async function showApp() {
    loginPage.style.display = 'none';
    appContainer.style.display = 'flex';
    
    // Сначала загружаем данные (сотрудников И задачи)
    await loadEmployees();
    await loadTasks();
    
    // --- ИСПРАВЛЕНИЕ: Ищем имя пользователя после загрузки сотрудников ---
    if (globalState.user && globalState.employees.length > 0) {
        // Ищем пользователя в загруженном списке по ID
        const userRecord = globalState.employees.find(emp => emp.id.toString() === globalState.user.id.toString());
        
        if (userRecord) {
            globalState.user.name = userRecord.name;
            globalState.user.avatar = userRecord.name.split(' ').map(n => n[0]).join('');
        } else {
            // Если не нашли, ставим заглушку
            globalState.user.name = globalState.user.role;
            globalState.user.avatar = globalState.user.role[0];
        }
    }
    // --- КОНЕЦ ИСПРАВЛЕНИЯ ---

    // Только потом обновляем UI
    updateUserInfo();
    updateUIForPermissions();
}

function showLogin() {
    loginPage.style.display = 'flex';
    appContainer.style.display = 'none';
    // Очищаем поля при выходе
    usernameInput.value = '';
    passwordInput.value = '';
}

function updateUserInfo() {
    if (globalState.user) {
        userAvatar.textContent = globalState.user.avatar;
        userName.textContent = globalState.user.name;
        userRole.textContent = globalState.user.role; // 'admin', 'manager', 'user'
    }
}

/**
 * ОБНОВЛЕНО: Права теперь берутся из globalState.user.role
 */
function updateUIForPermissions() {
    if (!globalState.user) return; // Добавлена проверка
    
    const role = globalState.user.role; // 'admin', 'manager', 'user'

    // Менеджеры и Админы могут назначать задачи
    if (role === 'admin' || role === 'manager') {
        addTaskBtn.style.display = 'flex';
        addTaskMenu.style.display = 'flex';
        assigneeGroup.style.display = 'block';
        showAddEmployeeModalBtn.style.display = 'flex'; // Показываем кнопку "Добавить сотрудника"
    } else { // 'user'
        addTaskBtn.style.display = 'none';
        addTaskMenu.style.display = 'none';
        assigneeGroup.style.display = 'none';
        showAddEmployeeModalBtn.style.display = 'none'; // Скрываем кнопку "Добавить сотрудника"
    }
    
    // Только Админы и Менеджеры видят аналитику
    if (role === 'admin' || role === 'manager') {
        analyticsMenu.style.display = 'flex';
    } else {
        analyticsMenu.style.display = 'none';
    }
}

function showAddTaskModal() {
    addTaskModal.style.display = 'flex';
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    document.getElementById('taskDeadline').value = tomorrow.toISOString().split('T')[0];
    
    populateAssigneeSelect();
    addSkillsFilterToModal();
}

function showAddEmployeeModal() {
    // Очистка формы перед показом
    employeeNameInput.value = '';
    employeeLoginInput.value = '';
    employeePasswordInput.value = '';
    employeePositionInput.value = '';
    employeeRoleSelect.value = 'user';
    employeeSkillsInput.value = '';
    employeeError.style.display = 'none';
    // На крестик навешан data-modal="addEmployeeModal", поэтому закрытие через close-modal сработает
    addEmployeeModal.style.display = 'flex'; 
}

function closeAddEmployeeModal() {
    addEmployeeModal.style.display = 'none';
    employeeError.style.display = 'none';
}


// ======================================================
// 		 Логика Назначения и Фильтрации Сотрудников (Server)
// ======================================================

function populateAssigneeSelect(filterSkills = []) {
    taskAssignee.innerHTML = '';
    
    // Добавлена проверка на существование user
    if (!globalState.user) return; 

    const selfOption = document.createElement('option');
    selfOption.value = globalState.user.id; // Используем ID из токена
    selfOption.textContent = `${globalState.user.name} (себе)`;
    taskAssignee.appendChild(selfOption);
    
    let filteredEmployees = globalState.employees; // Используем globalState
    
    if (filterSkills.length > 0) {
        filteredEmployees = globalState.employees.filter(employee => {
            if (!employee.skills) return false; 
            
            return filterSkills.some(skill => 
                employee.skills.some(empSkill => 
                    empSkill.toLowerCase().includes(skill.toLowerCase())
                )
            );
        });
    }
    
    filteredEmployees.forEach(employee => {
        // Сравниваем реальные ID
        if (employee.id.toString() !== globalState.user.id.toString()) { 
            const option = document.createElement('option');
            option.value = employee.id; // Настоящий ID из базы
            option.textContent = `${employee.name} - ${employee.position} (${(employee.skills || []).join(', ')})`;
            option.setAttribute('data-skills', (employee.skills || []).join(','));
            taskAssignee.appendChild(option);
        }
    });
    
    if (filterSkills.length > 0) {
        const filterInfo = document.createElement('option');
        filterInfo.disabled = true;
        filterInfo.textContent = `--- Отфильтровано по: ${filterSkills.join(', ')} ---`;
        taskAssignee.appendChild(filterInfo);
    }
}

function addSkillsFilterToModal() {
    const existingFilter = document.getElementById('skillsFilterGroup');
    if (existingFilter) existingFilter.remove();
    
    const skillsFilterGroup = document.createElement('div');
    skillsFilterGroup.id = 'skillsFilterGroup';
    skillsFilterGroup.className = 'form-group';
    skillsFilterGroup.innerHTML = `
        <label for="skillsFilter">Фильтр по навыкам</label>
        <div class="skills-filter-container">
            <input type="text" id="skillsFilter" placeholder="Введите навыки через запятую (например: JavaScript, React)">
            <button type="button" id="applySkillsFilter" class="filter-btn">
                <i class="fas fa-filter"></i> Применить фильтр
            </button>
            <button type="button" id="clearSkillsFilter" class="filter-btn clear">
                <i class="fas fa-times"></i> Сбросить
            </button>
        </div>
        <div class="skills-suggestions">
            <span class="suggestions-label">Популярные навыки:</span>
            <div class="suggestions-tags" id="suggestionsTags"></div>
        </div>
    `;
    
    assigneeGroup.parentNode.insertBefore(skillsFilterGroup, assigneeGroup);
    populateSkillSuggestions();
    
    document.getElementById('applySkillsFilter').addEventListener('click', applySkillsFilter);
    document.getElementById('clearSkillsFilter').addEventListener('click', clearSkillsFilter);
    document.getElementById('skillsFilter').addEventListener('keypress', function(e) {
        if (e.key === 'Enter') applySkillsFilter();
    });
}

function applySkillsFilter() {
    const skillsInput = document.getElementById('skillsFilter').value;
    if (skillsInput.trim()) {
        const skills = skillsInput.split(',').map(skill => skill.trim()).filter(skill => skill);
        populateAssigneeSelect(skills);
    }
}

function clearSkillsFilter() {
    document.getElementById('skillsFilter').value = '';
    populateAssigneeSelect();
}

function populateSkillSuggestions() {
    const suggestionsTags = document.getElementById('suggestionsTags');
    const allSkills = getAllUniqueSkills();
    const topSkills = allSkills.slice(0, 8);
    
    suggestionsTags.innerHTML = topSkills.map(skill => `
        <span class="skill-suggestion-tag" data-skill="${skill}">${skill}</span>
    `).join('');
    
    document.querySelectorAll('.skill-suggestion-tag').forEach(tag => {
        tag.addEventListener('click', function() {
            const skill = this.getAttribute('data-skill');
            document.getElementById('skillsFilter').value = skill;
            applySkillsFilter();
        });
    });
}

function getAllUniqueSkills() {
    // --- ИСПРАВЛЕНИЕ: Используем globalState.employees ---
    const allSkills = globalState.employees.flatMap(employee => employee.skills || []);
    // --- КОНЕЦ ИСПРАВЛЕНИЯ ---
    
    const skillCount = {};
    allSkills.forEach(skill => {
        skillCount[skill] = (skillCount[skill] || 0) + 1;
    });
    return Object.keys(skillCount).sort((a, b) => skillCount[b] - skillCount[a]);
}

// ======================================================
// 		 		Логика Задач (Отображение и Фильтры)
// ======================================================

/**
 * Добавление сотрудника
 */
async function handleSaveEmployee() {
    const name = employeeNameInput.value.trim();
    const login = employeeLoginInput.value.trim();
    const password = employeePasswordInput.value.trim();
    const position = employeePositionInput.value.trim();
    const role = employeeRoleSelect.value;
    
    // Преобразуем строку навыков в массив строк (для PostgreSQL)
    const skills = employeeSkillsInput.value
        .split(',')
        .map(s => s.trim())
        .filter(s => s.length > 0); 

    // Простая валидация
    if (!name || !login || !password || !position) {
        employeeError.textContent = 'Пожалуйста, заполните все поля со звездочкой.';
        employeeError.style.display = 'block';
        return;
    }
    
    // Минимальная длина пароля
    if (password.length < 8) {
        employeeError.textContent = 'Пароль должен быть не менее 8 символов.';
        employeeError.style.display = 'block';
        return;
    }

    employeeError.style.display = 'none';

    try {
        const newEmployeeData = {
            name,
            login,
            password,
            position,
            role,
            skills: skills.length > 0 ? skills : null // Отправляем null, если навыков нет
        };

        // Отправляем запрос на бэкенд
        await apiFetch('/users', {
            method: 'POST',
            body: JSON.stringify(newEmployeeData)
        });

        // Успех: Перезагружаем список сотрудников и закрываем окно
        await loadEmployees();
        closeAddEmployeeModal();
        showEmployees(); // Показываем обновленный список

    } catch (error) {
        const errorMsg = error.error === 'Пользователь с таким логином уже существует' 
            ? 'Логин уже занят. Выберите другой.' 
            : 'Ошибка сервера при добавлении сотрудника.';
        
        console.error("Ошибка при добавлении сотрудника:", error);
        employeeError.textContent = errorMsg;
        employeeError.style.display = 'block';
    }
}

/**
 * (ИСПРАВЛЕННАЯ ВЕРСИЯ)
 */
async function saveTask() {
    const title = taskTitle.value.trim();
    const description = taskDescription.value.trim();
    const deadline = taskDeadline.value.trim();
    // const priority = taskPriority.value; <-- Этого нет
    const importance = parseInt(taskImportance.value, 10);
    const complexity = parseInt(taskComplexity.value, 10);

    // Используем числовой ID, если он есть
    let assigneeId = taskAssignee.value ? parseInt(taskAssignee.value, 10) : null;

    // Временно жестко задаем teamId для менеджера, пока нет UI
    let teamId = null;
    if (globalState.user.role === 'manager' && assigneeId) {
        // Для примера, зададим teamId=1. 
        teamId = 1; 
    }

    if (!title || !deadline) {
        alert('Заголовок и срок должны быть заполнены.');
        return;
    }

    try {
        const taskData = {
            title,
            description,
            deadline,
            // --- ФИНАЛЬНОЕ ИСПРАВЛЕНИЕ #1: Явно задаем приоритет ---
            priority: 'medium', 
            // --- КОНЕЦ ИСПРАВЛЕНИЯ ---
            importance,
            complexity,
            assigneeId,
            teamId
        };
        
        // --- ФИНАЛЬНОЕ ИСПРАВЛЕНИЕ #2: Правильно вызываем apiFetch ---
        // (Мы не определили apiFetch как метод, поэтому используем его как функцию)
        await apiFetch('/tasks', {
            method: 'POST',
            body: JSON.stringify(taskData)
        });
        // --- КОНЕЦ ИСПРАВЛЕНИЯ ---


        await loadTasks(); 
        
        addTaskModal.style.display = 'none';
        resetTaskForm();
        clearSkillsFilter();
        alert('Задача успешно создана!');

    } catch (error) {
        console.error('Ошибка при создании задачи:', error);
        alert('Не удалось создать задачу. Проверьте консоль.');
    }
}

function resetTaskForm() {
    document.getElementById('taskTitle').value = '';
    document.getElementById('taskDescription').value = '';
    document.getElementById('taskImportance').value = '5';
    document.getElementById('taskComplexity').value = '5';
}

function calculateQuadrant(importance, deadline) {
    const today = new Date();
    const taskDate = new Date(deadline);
    const timeDiff = taskDate.getTime() - today.getTime();
    const daysDiff = Math.ceil(timeDiff / (1000 * 3600 * 24));
    
    const isUrgent = daysDiff <= 7;
    const isImportant = importance >= 7;
    
    if (isUrgent && isImportant) return 1;
    if (!isUrgent && isImportant) return 2;
    if (isUrgent && !isImportant) return 3;
    return 4;
}

/**
 * (ИСПРАВЛЕННАЯ ВЕРСИЯ)
 */
async function filterTasks(filter) {
    currentFilter = filter;
    
    await loadTasks(); // Вызываем loadTasks() для обновления данных
    
    document.querySelectorAll('.action-button').forEach(btn => {
        btn.classList.remove('filter-active');
    });
    
    // Обновленная логика подсветки кнопок
    const buttonIds = {
        'all': 'allTasksBtn',
        'urgent': 'urgentTasksBtn',
        'important': 'importantTasksBtn',
        'completed': 'completedTasksBtn'
    };
    
    if (buttonIds[filter]) {
        document.getElementById(buttonIds[filter]).classList.add('filter-active');
    }
}

/**
 * (ИСПРАВЛЕННАЯ ВЕРСИЯ)
 */
function getFilteredTasks() {
    // Используем globalState.tasks
    let filteredTasks = globalState.tasks; 
    
    switch(currentFilter) {
        case 'urgent':
            filteredTasks = filteredTasks.filter(task => isTaskUrgent(task) && !task.completed);
            break;
        case 'important':
            filteredTasks = filteredTasks.filter(task => task.importance >= 7 && !task.completed);
            break;
        case 'completed':
            filteredTasks = filteredTasks.filter(task => task.completed);
            break;
        
        // 'all' показывает ВСЕ задачи
        case 'all':
        default:
            break; // Оставляем все задачи
    }
    
    const searchText = searchInput.value.toLowerCase();
    if (searchText) {
        filteredTasks = filteredTasks.filter(task => 
            task.title.toLowerCase().includes(searchText) ||
            task.description.toLowerCase().includes(searchText)
        );
    }
    
    return filteredTasks;
}

/**
 * (ИСПРАВЛЕННАЯ ВЕРСИЯ)
 */
function renderTasks(filter = 'all') {
    currentView = 'tasks';
    pageTitle.textContent = 'Матрица Эйзенхауэра';
    actionButtons.style.display = 'flex';
    
    const filteredTasks = getFilteredTasks();
    
    const quadrants = { 1: { title: "Срочно и Важно", tasks: [] }, 2: { title: "Не срочно, но важно", tasks: [] }, 3: { title: "Срочно, но не важно", tasks: [] }, 4: { title: "Не срочно и не важно", tasks: [] } };
    
    filteredTasks.forEach(task => {
        // Пересчитываем квадрант на лету
        task.quadrant = calculateQuadrant(task.importance, task.deadline);
        if (quadrants[task.quadrant]) {
            quadrants[task.quadrant].tasks.push(task);
        }
    });
    
    contentArea.innerHTML = `
        <div class="eisenhower-grid">
            ${[1, 2, 3, 4].map(quadrantId => `
                <div class="quadrant quadrant-${quadrantId}">
                    <div class="quadrant-header">
                        <div class="quadrant-title">${quadrants[quadrantId].title}</div>
                        <div class="quadrant-count">${quadrants[quadrantId].tasks.length}</div>
                    </div>
                    <div class="quadrant-tasks">
                        ${quadrants[quadrantId].tasks.length > 0 ? 
                            quadrants[quadrantId].tasks.map(task => `
                                <div class="task-item ${task.completed ? 'task-completed' : ''}" data-task-id="${task.id}">
                                    <div class="task-header">
                                        <div class="task-title">
                                            ${task.title}
                                            ${task.completed ? '<span class="completed-badge">Выполнено</span>' : ''}
                                        </div>
                                        <span class="complexity-badge complexity-${task.complexity >= 7 ? 'high' : task.complexity >= 4 ? 'medium' : 'low'}">
                                            Сложность: ${task.complexity}/10
                                        </span>
                                    </div>
                                    <div class="task-description">${task.description}</div>
                                    <div class="task-meta">
                                        <span><i class="far fa-calendar"></i> ${formatDate(task.deadline)}</span>
                                        <span><i class="fas fa-bolt"></i> Важность: ${task.importance}/10</span>
                                        ${task.assigned ? `<span><i class="fas fa-user"></i> ${task.assigned}</span>` : ''}
                                    </div>
                                    <div class="task-actions">
                                        
                                        <button class="task-action-btn complete-btn" onclick="toggleTask('${task.id}')">
                                            <i class="fas fa-${task.completed ? 'undo' : 'check'}"></i> 
                                            ${task.completed ? 'Выполнено' : 'Выполнить'}
                                        </button>
                                        
                                        <button class="task-action-btn delete-btn" onclick="deleteTask('${task.id}')" 
                                            ${!canDeleteTask(task) ? 'disabled style="opacity: 0.5; cursor: not-allowed;"' : ''}>
                                            <i class="fas fa-trash"></i> Удалить
                                        </button>
                                    </div>
                                </div>
                            `).join('') :
                            `<div class="quadrant-empty">Нет задач в этом квадранте</div>`
                        }
                    </div>
                </div>
            `).join('')}
        </div>
    `;
}

// TODO: Обновить на основе роли из globalState
function canDeleteTask(task) {
    const user = globalState.user;
    if (!user) return false;

    // Сравниваем ID (числа), а не строки
    const userId = parseInt(user.id, 10);
    const taskCreatedBy = parseInt(task.createdBy, 10);
    const taskAssignedTo = parseInt(task.assignedTo, 10);

    if (user.role === 'admin') return true;
    if (user.role === 'manager' && taskCreatedBy === userId) return true;
    if (user.role === 'user' && (taskAssignedTo === userId || taskCreatedBy === userId)) {
        return true;
    }
    return false;
}

function isTaskUrgent(task) {
    const today = new Date();
    const taskDate = new Date(task.deadline);
    const timeDiff = taskDate.getTime() - today.getTime();
    const daysDiff = Math.ceil(timeDiff / (1000 * 3600 * 24));
    return daysDiff <= 7;
}

function formatDate(dateString) {
    const date = new Date(dateString);
    return date.toLocaleDateString('ru-RU');
}

/**
 * (ИСПРАВЛЕННАЯ ВЕРСИЯ)
 */
async function toggleTask(taskId) {
    // Находим задачу в globalState, чтобы узнать ее текущий статус
    // Сравниваем строки, так как ID из data-task-id приходит строкой
    const task = globalState.tasks.find(t => t.id.toString() === taskId.toString());
    if (!task) {
        console.error('Задача для toggle не найдена:', taskId);
        return;
    }

    // Определяем новый статус
    const newStatus = task.completed ? 'in_progress' : 'done';

    try {
        await apiFetch(`/tasks/${taskId}`, {
            method: 'PATCH',
            body: JSON.stringify({ status: newStatus }) // Отправляем новый статус
        });

        // Обновляем задачи с сервера
        await loadTasks();

    } catch (error) {
        console.error("Ошибка при обновлении статуса:", error);
        alert('Не удалось обновить статус задачи.');
    }
}

/**
 * (ИСПРАВЛЕННАЯ ВЕРСИЯ)
 */
async function deleteTask(taskId) {
    if (confirm('Вы уверены, что хотите удалить эту задачу?')) {
        try {
            await apiFetch(`/tasks/${taskId}`, {
                method: 'DELETE'
            });

            // Обновляем задачи с сервера
            await loadTasks();

        } catch (error) {
            console.error("Ошибка при удалении задачи:", error);
            alert('Не удалось удалить задачу.');
        }
    }
}

// ======================================================
// 		 		Просмотр (пока Mock)
// ======================================================

// TODO: Переписать на `GET /teams` и `GET /teams/:id/members`
function showEmployees() {
    employeesGrid.innerHTML = globalState.employees.map(employee => `
        <div class="employee-card">
            <div class="employee-avatar">${employee.name.split(' ').map(n => n[0]).join('')}</div>
            <div class="employee-info">
                <div class="employee-name">${employee.name}</div>
                <div class="employee-position">${employee.position}</div>
                <div class="employee-skills">
                    ${(employee.skills || []).map(skill => `<span class="skill-tag">${skill}</span>`).join('')}
                </div>
            </div>
        </div>
    `).join('');
    employeesModal.style.display = 'flex';
}

// TODO: Переписать на `GET /analytics/overview`
function showAnalytics() {
    currentView = 'analytics';
    pageTitle.textContent = 'Аналитика задач';
    actionButtons.style.display = 'none';
    
    // Используем реальные данные
    const allTasks = globalState.tasks; 
    const completedTasks = allTasks.filter(task => task.completed);
    const pendingTasks = allTasks.filter(task => !task.completed);
    
    const quadrantStats = {1: 0, 2: 0, 3: 0, 4: 0};
    allTasks.forEach(task => {
        const q = calculateQuadrant(task.importance, task.deadline); // Пересчет
        if (quadrantStats[q] !== undefined) {
            quadrantStats[q]++;
        }
    });
    
    const complexityStats = {low: 0, medium: 0, high: 0};
    allTasks.forEach(task => {
        if (task.complexity >= 7) complexityStats.high++;
        else if (task.complexity >= 4) complexityStats.medium++;
        else complexityStats.low++;
    });
    
    contentArea.innerHTML = `
        <div class="analytics-container">
            <div class="stats-cards">
                <div class="stat-card">
                    <div class="stat-value">${allTasks.length}</div>
                    <div class="stat-label">Всего задач</div>
                </div>
                <div class="stat-card">
                    <div class="stat-value">${pendingTasks.length}</div>
                    <div class="stat-label">В работе</div>
                </div>
                <div class="stat-card">
                    <div class="stat-value">${completedTasks.length}</div>
                    <div class="stat-label">Выполнено</div>
                </div>
            </div>
            <div class="charts-grid">
                <div class="chart-container">
                    <h3>Статус задач</h3>
                    <canvas id="completionChart"></canvas>
                </div>
                 <div class="chart-container">
                    <h3>Квадранты</h3>
                    <canvas id="quadrantChart"></canvas>
                </div>
                 <div class="chart-container">
                    <h3>Сложность</h3>
                    <canvas id="complexityChart"></canvas>
                </div>
            </div>
        </div>
    `;
    
    // Вызываем рендер чартов
    renderCharts(completedTasks.length, pendingTasks.length, quadrantStats, complexityStats);
}

function renderCharts(completedCount, pendingCount, quadrantStats, complexityStats) {
    try {
        const completionCtx = document.getElementById('completionChart');
        if (completionCtx) {
            new Chart(completionCtx, {
                type: 'doughnut',
                data: {
                    labels: ['В работе', 'Выполнено'],
                    datasets: [{
                        label: 'Статус задач',
                        data: [pendingCount, completedCount],
                        backgroundColor: ['#f59e0b', '#10b981'],
                        hoverOffset: 4
                    }]
                }
            });
        }

        const quadrantCtx = document.getElementById('quadrantChart');
        if (quadrantCtx) {
            new Chart(quadrantCtx, {
                type: 'pie',
                data: {
                    labels: ['1. Срочно/Важно', '2. Не срочно/Важно', '3. Срочно/Не важно', '4. Не срочно/Не важно'],
                    datasets: [{
                        label: 'Квадранты',
                        data: [quadrantStats[1], quadrantStats[2], quadrantStats[3], quadrantStats[4]],
                        backgroundColor: ['#ef4444', '#3b82f6', '#f59e0b', '#84cc16'],
                        hoverOffset: 4
                    }]
                }
            });
        }
        
        const complexityCtx = document.getElementById('complexityChart');
        if (complexityCtx) {
             new Chart(complexityCtx, {
                type: 'bar',
                data: {
                    labels: ['Низкая', 'Средняя', 'Высокая'],
                    datasets: [{
                        label: 'Сложность задач',
                        data: [complexityStats.low, complexityStats.medium, complexityStats.high],
                        backgroundColor: ['#10b981', '#f59e0b', '#ef4444'],
                    }]
                },
                options: {
                    scales: {
                        y: {
                            beginAtZero: true
                        }
                    },
                    plugins: {
                        legend: {
                            display: false
                        }
                    }
                }
            });
        }

    } catch(e) {
        console.error("Ошибка при рендеринге чартов:", e);
    }
}

function showTasks() {
    renderTasks(currentFilter);
}

// ======================================================
// 			 	    Инициализация
// ======================================================

// Добавляем обработчики событий
loginBtn.addEventListener('click', handleLogin);
logoutBtn.addEventListener('click', handleLogout);
addTaskBtn.addEventListener('click', showAddTaskModal);
addTaskMenu.addEventListener('click', showAddTaskModal);
saveTaskBtn.addEventListener('click', saveTask);
employeesMenu.addEventListener('click', showEmployees);
analyticsMenu.addEventListener('click', showAnalytics);
mainMenu.addEventListener('click', showTasks);

// Обработчики кнопок фильтров
document.getElementById('urgentTasksBtn').addEventListener('click', () => filterTasks('urgent'));
document.getElementById('importantTasksBtn').addEventListener('click', () => filterTasks('important'));
document.getElementById('completedTasksBtn').addEventListener('click', () => filterTasks('completed'));
document.getElementById('allTasksBtn').addEventListener('click', () => filterTasks('all'));

// Обработчики для модальных окон
document.querySelectorAll('.close-modal').forEach(btn => {
    btn.addEventListener('click', function() {
        const modalId = this.getAttribute('data-modal');
        document.getElementById(modalId).style.display = 'none';
        // Добавлено закрытие модального окна добавления сотрудника
        if (modalId === 'addEmployeeModal') closeAddEmployeeModal();
    });
});
window.addEventListener('click', function(event) {
    if (event.target.classList.contains('modal')) {
        event.target.style.display = 'none';
    }
});
searchInput.addEventListener('input', function() {
    if (currentView === 'tasks') {
        renderTasks(currentFilter);
    }
});

// Обработчики для сотрудников
showAddEmployeeModalBtn.addEventListener('click', showAddEmployeeModal);
saveEmployeeBtn.addEventListener('click', handleSaveEmployee);


// Запускаем проверку авторизации при загрузке
document.addEventListener('DOMContentLoaded', initAuth);