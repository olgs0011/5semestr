import React, { useState, useEffect, useMemo } from 'react';
import { 
    getTasksApi, 
    createTaskApi, 
    updateTaskApi, 
    deleteTaskApi, 
    getEmployeesApi, 
    createEmployeeApi 
} from '../../api/api';

// Переносим хелперы из script.js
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

function formatDate(dateString) {
    if (!dateString) return '';
    const date = new Date(dateString);
    return date.toLocaleDateString('ru-RU');
}

// Главный компонент приложения
const AppLayout = ({ user, onLogout }) => {
    // --- Глобальное состояние (замена globalState) ---
    const [userInfo, setUserInfo] = useState(user); // user (id, role, jti)
    const [employees, setEmployees] = useState([]); // globalState.employees
    const [tasks, setTasks] = useState([]);         // globalState.tasks
    const [currentFilter, setCurrentFilter] = useState('all');
    const [currentView, setCurrentView] = useState('tasks');
    const [searchTerm, setSearchTerm] = useState('');

    // --- Состояние модальных окон ---
    const [isTaskModalOpen, setTaskModalOpen] = useState(false);
    const [isEmployeesModalOpen, setEmployeesModalOpen] = useState(false);
    const [isAddEmployeeModalOpen, setAddEmployeeModalOpen] = useState(false);

    // --- Загрузка данных при старте ---
    useEffect(() => {
        loadData();
    }, []);

    const loadData = async () => {
        try {
            const loadedEmployees = await getEmployeesApi();
            setEmployees(loadedEmployees);
            
            // Теперь, когда сотрудники загружены, найдем имя текущего пользователя
            const currentUserData = loadedEmployees.find(emp => emp.id.toString() === user.id.toString());
            if (currentUserData) {
                setUserInfo(prev => ({
                    ...prev,
                    name: currentUserData.name,
                    avatar: currentUserData.name.split(' ').map(n => n[0]).join('')
                }));
            }

            const loadedTasks = await getTasksApi();
            setTasks(loadedTasks.map(task => ({
                ...task,
                deadline: task.deadline.split('T')[0],
                completed: task.status === 'done' || task.status === 'canceled'
            })));

        } catch (error) {
            console.error("Ошибка загрузки данных:", error);
        }
    };
    
    // --- Логика задач (Фильтрация) ---
    const filteredTasks = useMemo(() => {
        let filtered = tasks;

        switch (currentFilter) {
            case 'urgent':
                filtered = filtered.filter(task => calculateQuadrant(task.importance, task.deadline) === 1 && !task.completed);
                break;
            case 'important':
                filtered = filtered.filter(task => (calculateQuadrant(task.importance, task.deadline) === 1 || calculateQuadrant(task.importance, task.deadline) === 2) && !task.completed);
                break;
            case 'completed':
                filtered = filtered.filter(task => task.completed);
                break;
            case 'all':
            default:
                // Показываем все (и завершенные, и нет)
                break;
        }

        if (searchTerm) {
            filtered = filtered.filter(task => 
                task.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
                task.description.toLowerCase().includes(searchTerm.toLowerCase())
            );
        }
        
        return filtered;
    }, [tasks, currentFilter, searchTerm]);

    // Группировка по квадрантам
    const quadrants = useMemo(() => {
        const q = { 1: [], 2: [], 3: [], 4: [] };
        filteredTasks.forEach(task => {
            if (task.completed && currentFilter !== 'completed') return; // Скрываем завершенные из обычных
            const quad = calculateQuadrant(task.importance, task.deadline);
            if (q[quad]) q[quad].push(task);
        });
        return q;
    }, [filteredTasks, currentFilter]);
    
    // --- Обработчики Задач ---
    const handleSaveTask = async (taskData) => {
        try {
            await createTaskApi(taskData);
            setTaskModalOpen(false);
            loadTasks(); // Перезагружаем задачи
        } catch (error) {
            console.error("Ошибка сохранения задачи:", error);
            alert("Не удалось сохранить задачу.");
        }
    };

    const handleToggleTask = async (task) => {
        const newStatus = task.completed ? 'in_progress' : 'done';
        try {
            await updateTaskApi(task.id, { status: newStatus });
            loadTasks(); // Перезагружаем
        } catch (error) {
            console.error("Ошибка обновления задачи:", error);
        }
    };

    const handleDeleteTask = async (taskId) => {
        if (window.confirm('Вы уверены, что хотите удалить эту задачу?')) {
            try {
                await deleteTaskApi(taskId);
                loadTasks(); // Перезагружаем
            } catch (error) {
                console.error("Ошибка удаления задачи:", error);
            }
        }
    };

    // --- Обработчики Сотрудников ---
    const handleSaveEmployee = async (employeeData) => {
        try {
            await createEmployeeApi(employeeData);
            setAddEmployeeModalOpen(false);
            loadEmployees(); // Перезагружаем сотрудников
        } catch (error) {
            console.error("Ошибка добавления сотрудника:", error);
            alert("Не удалось добавить сотрудника. " + (error.error || ''));
        }
    };
    
    // --- Права доступа (RBAC) ---
    const canAddTask = userInfo.role === 'admin' || userInfo.role === 'manager';
    const canSeeAnalytics = userInfo.role === 'admin' || userInfo.role === 'manager';

    return (
        <div className="app-container" style={{ display: 'flex' }}>
            {/* 1. Сайдбар */}
            <aside className="sidebar">
                <div className="logo"><i className="fas fa-tasks"></i><span>TaskManager</span></div>
                <div className="user-info">
                    <div className="user-avatar" id="userAvatar">{userInfo.avatar || '..'}</div>
                    <div className="user-details">
                        <div className="user-name" id="userName">{userInfo.name || '...'}</div>
                        <div className="user-role" id="userRole">{userInfo.role}</div>
                    </div>
                </div>
                <ul className="menu">
                    <li className={`menu-item ${currentView === 'tasks' ? 'active' : ''}`} onClick={() => setCurrentView('tasks')}>
                        <i className="fas fa-home"></i><span>Главная</span>
                    </li>
                    {canAddTask && (
                        <li className="menu-item" onClick={() => setTaskModalOpen(true)}>
                            <i className="fas fa-plus-circle"></i><span>Добавить задачу</span>
                        </li>
                    )}
                    {canSeeAnalytics && (
                        <li className={`menu-item ${currentView === 'analytics' ? 'active' : ''}`} onClick={() => setCurrentView('analytics')}>
                            <i className="fas fa-chart-pie"></i><span>Аналитика</span>
                        </li>
                    )}
                    <li className="menu-item" onClick={() => setEmployeesModalOpen(true)}>
                        <i className="fas fa-users"></i><span>Сотрудники</span>
                    </li>
                    <li className="menu-item" onClick={onLogout}>
                        <i className="fas fa-sign-out-alt"></i><span>Выход</span>
                    </li>
                </ul>
            </aside>

            {/* 2. Основной контент */}
            <main className="main-content">
                <div className="content-wrapper">
                    <div className="top-bar">
                        <div className="page-title" id="pageTitle">
                            {currentView === 'tasks' ? 'Матрица Эйзенхауэра' : 'Аналитика'}
                        </div>
                        <div className="search-box">
                            <i className="fas fa-search"></i>
                            <input 
                                type="text" 
                                placeholder="Поиск задач..." 
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                            />
                        </div>
                    </div>

                    {/* Область контента (меняется) */}
                    <div className="content-area" id="contentArea">
                        {currentView === 'tasks' && (
                            <TaskMatrix 
                                quadrants={quadrants}
                                onToggleTask={handleToggleTask}
                                onDeleteTask={handleDeleteTask}
                                currentUser={userInfo}
                            />
                        )}
                        {currentView === 'analytics' && (
                            <AnalyticsDashboard tasks={tasks} />
                        )}
                    </div>

                    {/* Кнопки действий */}
                    {currentView === 'tasks' && (
                        <div className="action-buttons" id="actionButtons">
                            {canAddTask && (
                                <button className="action-button btn-primary" onClick={() => setTaskModalOpen(true)}>
                                    <i className="fas fa-plus"></i> Добавить задачу
                                </button>
                            )}
                            <button className={`action-button btn-secondary ${currentFilter === 'urgent' ? 'filter-active' : ''}`} onClick={() => setCurrentFilter('urgent')}>
                                <i className="fas fa-fire"></i> Срочные задачи
                            </button>
                            <button className={`action-button btn-secondary ${currentFilter === 'important' ? 'filter-active' : ''}`} onClick={() => setCurrentFilter('important')}>
                                <i className="fas fa-star"></i> Важные задачи
                            </button>
                            <button className={`action-button btn-secondary ${currentFilter === 'completed' ? 'filter-active' : ''}`} onClick={() => setCurrentFilter('completed')}>
                                <i className="fas fa-check-circle"></i> Выполненные задачи
                            </button>
                             <button className={`action-button btn-secondary ${currentFilter === 'all' ? 'filter-active' : ''}`} onClick={() => setCurrentFilter('all')}>
                                <i className="fas fa-list"></i> Все задачи
                            </button>
                        </div>
                    )}
                </div>
            </main>
            
            {/* 3. Модальные окна */}
            {isTaskModalOpen && (
                <AddTaskModal 
                    onClose={() => setTaskModalOpen(false)}
                    onSave={handleSaveTask}
                    employees={employees}
                    currentUser={userInfo}
                />
            )}
            {isEmployeesModalOpen && (
                <EmployeesModal 
                    onClose={() => setEmployeesModalOpen(false)}
                    onShowAdd={() => setAddEmployeeModalOpen(true)}
                    employees={employees}
                    canAdd={canAddTask} // Только админ/менеджер могут добавлять
                />
            )}
            {isAddEmployeeModalOpen && (
                <AddEmployeeModal 
                    onClose={() => setAddEmployeeModalOpen(false)}
                    onSave={handleSaveEmployee}
                />
            )}
        </div>
    );
};

// --- Компоненты-помощники (вставлены сюда для простоты) ---

const TaskMatrix = ({ quadrants, onToggleTask, onDeleteTask, currentUser }) => {
    
    const canDeleteTask = (task) => {
        if (currentUser.role === 'admin') return true;
        if (currentUser.role === 'manager' && task.created_by.toString() === currentUser.id.toString()) return true;
        if (currentUser.role === 'user' && (task.assignee_id.toString() === currentUser.id.toString() || task.created_by.toString() === currentUser.id.toString())) {
            return true;
        }
        return false;
    };

    const quadrantTitles = {
        1: "Срочно и Важно",
        2: "Не срочно, но важно",
        3: "Срочно, но не важно",
        4: "Не срочно и не важно"
    };

    return (
        <div className="eisenhower-grid">
            {[1, 2, 3, 4].map(qId => (
                <div className={`quadrant quadrant-${qId}`} key={qId}>
                    <div className="quadrant-header">
                        <div className="quadrant-title">{quadrantTitles[qId]}</div>
                        <div className="quadrant-count">{quadrants[qId].length}</div>
                    </div>
                    <div className="quadrant-tasks">
                        {quadrants[qId].length > 0 ? (
                            quadrants[qId].map(task => (
                                <div className={`task-item ${task.completed ? 'task-completed' : ''}`} data-task-id={task.id} key={task.id}>
                                    <div className="task-header">
                                        <div className="task-title">
                                            {task.title}
                                            {task.completed && <span className="completed-badge">Выполнено</span>}
                                        </div>
                                        <span className={`complexity-badge complexity-${task.complexity >= 7 ? 'high' : task.complexity >= 4 ? 'medium' : 'low'}`}>
                                            Сложность: {task.complexity}/10
                                        </span>
                                    </div>
                                    <div className="task-description">{task.description}</div>
                                    <div className="task-meta">
                                        <span><i className="far fa-calendar"></i> {formatDate(task.deadline)}</span>
                                        <span><i className="fas fa-bolt"></i> Важность: {task.importance}/10</span>
                                        {task.assignee_name && <span><i className="fas fa-user"></i> {task.assignee_name}</span>}
                                    </div>
                                    <div className="task-actions">
                                        <button className="task-action-btn complete-btn" onClick={() => onToggleTask(task)}>
                                            <i className={`fas fa-${task.completed ? 'undo' : 'check'}`}></i> 
                                            {task.completed ? 'Выполнено' : 'Выполнить'}
                                        </button>
                                        <button 
                                            className="task-action-btn delete-btn" 
                                            onClick={() => onDeleteTask(task.id)}
                                            disabled={!canDeleteTask(task)}
                                            style={!canDeleteTask(task) ? { opacity: 0.5, cursor: 'not-allowed' } : {}}
                                        >
                                            <i className="fas fa-trash"></i> Удалить
                                        </button>
                                    </div>
                                </div>
                            ))
                        ) : (
                            <div className="quadrant-empty">Нет задач в этом квадранте</div>
                        )}
                    </div>
                </div>
            ))}
        </div>
    );
};

const AddTaskModal = ({ onClose, onSave, employees, currentUser }) => {
    // Логика фильтрации навыков
    const [skillFilter, setSkillFilter] = useState('');
    
    // Получаем все уникальные навыки для кнопок
    const popularSkills = useMemo(() => {
        const allSkills = employees.flatMap(employee => employee.skills || []);
        const skillCount = {};
        allSkills.forEach(skill => {
            skillCount[skill] = (skillCount[skill] || 0) + 1;
        });
        return Object.keys(skillCount).sort((a, b) => skillCount[b] - skillCount[a]).slice(0, 8);
    }, [employees]);

    // Фильтруем список сотрудников
    const filteredEmployees = useMemo(() => {
        if (!skillFilter) return employees;
        const skills = skillFilter.toLowerCase().split(',').map(s => s.trim()).filter(s => s);
        return employees.filter(employee => {
            if (!employee.skills) return false;
            return skills.some(skill => 
                employee.skills.some(empSkill => 
                    empSkill.toLowerCase().includes(skill)
                )
            );
        });
    }, [employees, skillFilter]);

    // Обработчик сохранения
    const handleSubmit = (e) => {
        e.preventDefault();
        const formData = new FormData(e.target);
        const taskData = {
            title: formData.get('taskTitle'),
            description: formData.get('taskDescription'),
            deadline: formData.get('taskDeadline'),
            importance: parseInt(formData.get('taskImportance'), 10),
            complexity: parseInt(formData.get('taskComplexity'), 10),
            assigneeId: formData.get('taskAssignee') ? parseInt(formData.get('taskAssignee'), 10) : null,
            priority: 'medium' // Мы жестко задали это
        };
        onSave(taskData);
    };

    return (
        <div className="modal" style={{ display: 'flex' }} onClick={(e) => e.target === e.currentTarget && onClose()}>
            <div className="modal-content">
                <form onSubmit={handleSubmit}>
                    <div className="modal-header">
                        <div className="modal-title">Добавить новую задачу</div>
                        <div className="close-modal" onClick={onClose}>&times;</div>
                    </div>
                    {/* Поля формы из index.html */}
                    <div className="form-group">
                        <label htmlFor="taskTitle">Название задачи *</label>
                        <input type="text" id="taskTitle" name="taskTitle" placeholder="Введите название задачи" required />
                    </div>
                    <div className="form-group">
                        <label htmlFor="taskDescription">Описание задачи *</label>
                        <textarea id="taskDescription" name="taskDescription" placeholder="Введите описание задачи" rows="3" required></textarea>
                    </div>
                    <div className="form-group">
                        <label htmlFor="taskDeadline">Срок выполнения *</label>
                        <input type="date" id="taskDeadline" name="taskDeadline" defaultValue={new Date().toISOString().split('T')[0]} required />
                    </div>
                    <div className="form-group">
                        <label htmlFor="taskImportance">Важность (1-10)</label>
                        <input type="number" id="taskImportance" name="taskImportance" min="1" max="10" defaultValue="5" />
                    </div>
                    <div className="form-group">
                        <label htmlFor="taskComplexity">Сложность (1-10)</label>
                        <input type="number" id="taskComplexity" name="taskComplexity" min="1" max="10" defaultValue="5" />
                    </div>
                    
                    {/* Фильтр по навыкам */}
                    <div className="form-group" id="skillsFilterGroup">
                        <label htmlFor="skillsFilter">Фильтр по навыкам</label>
                        <div className="skills-filter-container">
                            <input 
                                type="text" 
                                id="skillsFilter" 
                                placeholder="Введите навыки через запятую..."
                                value={skillFilter}
                                onChange={(e) => setSkillFilter(e.target.value)}
                            />
                            <button type="button" className="filter-btn clear" onClick={() => setSkillFilter('')}>
                                <i className="fas fa-times"></i> Сбросить
                            </button>
                        </div>
                        <div className="skills-suggestions">
                            <span className="suggestions-label">Популярные навыки:</span>
                            <div className="suggestions-tags">
                                {popularSkills.map(skill => (
                                    <span 
                                        key={skill} 
                                        className="skill-suggestion-tag"
                                        onClick={() => setSkillFilter(skill)}
                                    >
                                        {skill}
                                    </span>
                                ))}
                            </div>
                        </div>
                    </div>
                    
                    {/* Выбор сотрудника */}
                    <div className="form-group" id="assigneeGroup">
                        <label htmlFor="taskAssignee">Назначить сотруднику</label>
                        <select id="taskAssignee" name="taskAssignee" defaultValue={currentUser.id}>
                            <option value={currentUser.id}>{currentUser.name} (себе)</option>
                            {filteredEmployees.filter(emp => emp.id.toString() !== currentUser.id.toString()).map(emp => (
                                <option key={emp.id} value={emp.id}>
                                    {emp.name} - {emp.position}
                                </option>
                            ))}
                        </select>
                    </div>
                    <button type="submit" className="login-btn" id="saveTaskBtn">Сохранить задачу</button>
                </form>
            </div>
        </div>
    );
};

const EmployeesModal = ({ onClose, onShowAdd, employees, canAdd }) => {
    return (
        <div className="modal" style={{ display: 'flex' }} onClick={(e) => e.target === e.currentTarget && onClose()}>
            <div className="modal-content" style={{ maxWidth: '800px' }}>
                <div className="modal-header">
                    <div className="modal-title">Сотрудники</div>
                    {canAdd && (
                        <button className="action-button btn-primary" style={{ marginLeft: 'auto', marginRight: '20px' }} onClick={onShowAdd}>
                            <i className="fas fa-plus"></i> Добавить
                        </button>
                    )}
                    <div className="close-modal" onClick={onClose}>&times;</div>
                </div>
                <div className="employees-content">
                    <div className="employees-grid">
                        {employees.map(employee => (
                            <div className="employee-card" key={employee.id}>
                                <div className="employee-avatar">{employee.name.split(' ').map(n => n[0]).join('')}</div>
                                <div className="employee-info">
                                    <div className="employee-name">{employee.name}</div>
                                    <div className="employee-position">{employee.position}</div>
                                    <div className="employee-skills">
                                        {(employee.skills || []).map(skill => <span key={skill} className="skill-tag">{skill}</span>)}
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
};

const AddEmployeeModal = ({ onClose, onSave }) => {
    const [error, setError] = useState(null);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError(null);
        const formData = new FormData(e.target);
        
        const password = formData.get('employeePassword');
        if (password.length < 8) {
            setError('Пароль должен быть не менее 8 символов.');
            return;
        }

        const employeeData = {
            name: formData.get('employeeName'),
            login: formData.get('employeeLogin'),
            password: password,
            position: formData.get('employeePosition'),
            role: formData.get('employeeRole'),
            skills: formData.get('employeeSkills').split(',').map(s => s.trim()).filter(s => s)
        };

        if (!employeeData.name || !employeeData.login || !employeeData.position) {
            setError('Пожалуйста, заполните все поля со звездочкой.');
            return;
        }

        try {
            await onSave(employeeData);
        } catch (err) {
            setError(err.error === 'Пользователь с таким логином уже существует' ? 'Логин уже занят.' : 'Ошибка сервера.');
        }
    };

    return (
        <div className="modal" style={{ display: 'flex' }} onClick={(e) => e.target === e.currentTarget && onClose()}>
            <div className="modal-content">
                <form onSubmit={handleSubmit}>
                    <div className="modal-header">
                        <div className="modal-title">Добавить нового сотрудника</div>
                        <div className="close-modal" onClick={onClose}>&times;</div>
                    </div>
                    
                    <div className="form-group">
                        <label htmlFor="employeeName">Полное имя *</label>
                        <input type="text" id="employeeName" name="employeeName" placeholder="Например, Алексей П." required />
                    </div>
                    <div className="form-group">
                        <label htmlFor="employeeLogin">Логин *</label>
                        <input type="text" id="employeeLogin" name="employeeLogin" placeholder="Например, alex" required />
                    </div>
                    <div className="form-group">
                        <label htmlFor="employeePassword">Пароль *</label>
                        <input type="password" id="employeePassword" name="employeePassword" placeholder="Минимум 8 символов" required />
                    </div>
                    <div className="form-group">
                        <label htmlFor="employeePosition">Должность *</label>
                        <input type="text" id="employeePosition" name="employeePosition" placeholder="Например, Senior разработчик" required />
                    </div>
                    <div className="form-group">
                        <label htmlFor="employeeRole">Роль в системе</label>
                        <select id="employeeRole" name="employeeRole" defaultValue="user">
                            <option value="user">User (Сотрудник)</option>
                            <option value="manager">Manager (Менеджер)</option>
                            <option value="admin">Admin (Администратор)</option>
                        </select>
                    </div>
                    <div className="form-group">
                        <label htmlFor="employeeSkills">Навыки (через запятую)</label>
                        <input type="text" id="employeeSkills" name="employeeSkills" placeholder="Например, JavaScript, React, Node.js" />
                    </div>
                    
                    <button type="submit" className="login-btn" id="saveEmployeeBtn">Сохранить сотрудника</button>
                    {error && (
                        <div className="login-error" id="employeeError" style={{ display: 'block' }}>
                            {error}
                        </div>
                    )}
                </form>
            </div>
        </div>
    );
};

const AnalyticsDashboard = ({ tasks }) => {
    // (Логика аналитики из script.js)
    // Эта логика все еще на стороне клиента, но теперь в React
    const completedTasks = tasks.filter(task => task.completed);
    const pendingTasks = tasks.filter(task => !task.completed);
    
    const quadrantStats = {1: 0, 2: 0, 3: 0, 4: 0};
    tasks.forEach(task => {
        const q = calculateQuadrant(task.importance, task.deadline);
        if (quadrantStats[q] !== undefined) quadrantStats[q]++;
    });
    
    const complexityStats = {low: 0, medium: 0, high: 0};
    tasks.forEach(task => {
        if (task.complexity >= 7) complexityStats.high++;
        else if (task.complexity >= 4) complexityStats.medium++;
        else complexityStats.low++;
    });

    // (Для Chart.js нужна обертка useEffect, здесь простой HTML)
    return (
         <div className="analytics-container">
            <div className="stats-cards">
                <div className="stat-card">
                    <div className="stat-value">{tasks.length}</div>
                    <div className="stat-label">Всего задач</div>
                </div>
                <div className="stat-card">
                    <div className="stat-value">{pendingTasks.length}</div>
                    <div className="stat-label">В работе</div>
                </div>
                <div className="stat-card">
                    <div className="stat-value">{completedTasks.length}</div>
                    <div className="stat-label">Выполнено</div>
                </div>
            </div>
            <div className="charts-grid">
                <div className="chart-container">
                    <h3>Статус задач</h3>
                    {/* <canvas id="completionChart"></canvas> */}
                    <p>Выполнено: {completedTasks.length}</p>
                    <p>В работе: {pendingTasks.length}</p>
                </div>
                 <div className="chart-container">
                    <h3>Квадранты</h3>
                    <p>Q1: {quadrantStats[1]}</p>
                    <p>Q2: {quadrantStats[2]}</p>
                    <p>Q3: {quadrantStats[3]}</p>
                    <p>Q4: {quadrantStats[4]}</p>
                </div>
                 <div className="chart-container">
                    <h3>Сложность</h3>
                    <p>Высокая: {complexityStats.high}</p>
                    <p>Средняя: {complexityStats.medium}</p>
                    <p>Низкая: {complexityStats.low}</p>
                </div>
            </div>
        </div>
    );
};


export default AppLayout;