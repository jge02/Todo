import { type FormEvent, useEffect, useMemo, useState } from 'react'
import './App.css'

type ViewMode = 'login' | 'register'

type StoredUser = {
  username: string
  password: string
  friends: string[]
  incomingRequests: string[]
  outgoingRequests: string[]
  coins: number
}

type Task = {
  id: string
  content: string
  progress: string
  time: string
  rewardDescription: string
  rewardCoins: number
  completed: boolean
  accepted: boolean
  from: string
}

type AssignedTask = {
  to: string
  task: Task
}

type TimeMeta = { label: string; tone: 'danger' | 'info' | 'safe' | 'neutral' }

function getTimeMeta(task: Task): TimeMeta {
  if (!task.time) {
    return { label: '未设置截止', tone: 'neutral' }
  }
  const deadline = new Date(task.time)
  if (Number.isNaN(deadline.getTime())) {
    return { label: '未设置截止', tone: 'neutral' }
  }
  const diffMs = deadline.getTime() - Date.now()
  const diffHours = diffMs / 3600000
  if (diffHours <= 0) {
    return { label: '已到期', tone: 'danger' }
  }
  const remaining = Math.ceil(diffHours)
  if (diffHours <= 1) {
    return { label: `还剩 ${remaining} 小时`, tone: 'danger' }
  }
  if (diffHours <= 12) {
    return { label: `还剩 ${remaining} 小时`, tone: 'info' }
  }
  if (diffHours <= 24) {
    return { label: `还剩 ${remaining} 小时`, tone: 'safe' }
  }
  return { label: `还剩 ${remaining} 小时`, tone: 'neutral' }
}

function describeReward(task: Task) {
  const coins = Number.isFinite(task.rewardCoins) ? Math.max(0, task.rewardCoins) : 0
  const coinText = `${coins} 枚金币`
  return task.rewardDescription
    ? `${task.rewardDescription} · ${coinText}`
    : coinText
}

const STORAGE_KEY = 'todo-demo-users'
const TASK_STORAGE_KEY = 'todo-demo-user-tasks'

const generateId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`

const normalizeUser = (user: Partial<StoredUser>): StoredUser => ({
  username: user.username ?? '',
  password: user.password ?? '',
  friends: Array.isArray(user.friends) ? user.friends : [],
  incomingRequests: Array.isArray(user.incomingRequests)
    ? user.incomingRequests
    : [],
  outgoingRequests: Array.isArray(user.outgoingRequests)
    ? user.outgoingRequests
    : [],
  coins: typeof user.coins === 'number' ? user.coins : 0,
})

const normalizeTask = (task: Partial<Task>): Task => ({
  id: typeof task.id === 'string' ? task.id : generateId(),
  content:
    typeof task.content === 'string'
      ? task.content
      : typeof (task as any).text === 'string'
        ? ((task as any).text as string)
        : '未命名任务',
  progress:
    typeof task.progress === 'string'
      ? task.progress
      : task.completed
        ? '已完成'
        : '未开始',
  time: typeof task.time === 'string' ? task.time : '',
  rewardDescription:
    typeof (task as any).rewardDescription === 'string'
      ? (task as any).rewardDescription
      : typeof (task as any).reward === 'string'
        ? ((task as any).reward as string)
        : '',
  rewardCoins:
    typeof (task as any).rewardCoins === 'number'
      ? (task as any).rewardCoins
      : 0,
  completed: Boolean(task.completed),
  accepted: typeof task.accepted === 'boolean' ? task.accepted : true,
  from: typeof task.from === 'string' ? task.from : '自己',
})

const loadUsers = (): StoredUser[] => {
  try {
    const cached = localStorage.getItem(STORAGE_KEY)
    if (!cached) return []
    const parsed = JSON.parse(cached)
    return Array.isArray(parsed) ? parsed.map(normalizeUser) : []
  } catch {
    return []
  }
}

const persistUsers = (users: StoredUser[]) => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(users))
}

const loadTasksForUser = (username: string): Task[] => {
  try {
    const cached = localStorage.getItem(TASK_STORAGE_KEY)
    if (!cached) return []
    const parsed = JSON.parse(cached)
    if (!parsed || typeof parsed !== 'object') return []
    const tasks = (parsed as Record<string, Task[]>)[username]
    return Array.isArray(tasks) ? tasks.map((task) => normalizeTask(task)) : []
  } catch {
    return []
  }
}

const persistTasksForUser = (username: string, tasks: Task[]) => {
  try {
    const cached = localStorage.getItem(TASK_STORAGE_KEY)
    const parsed = cached ? JSON.parse(cached) : {}
    const store =
      parsed && typeof parsed === 'object'
        ? (parsed as Record<string, Task[]>)
        : {}
    store[username] = tasks
    localStorage.setItem(TASK_STORAGE_KEY, JSON.stringify(store))
  } catch {
    // ignore persistence errors for demo purposes
  }
}

function App() {
  const [view, setView] = useState<ViewMode>('register')
  const [users, setUsers] = useState<StoredUser[]>(() => loadUsers())
  const [registerForm, setRegisterForm] = useState({
    username: '',
    password: '',
    confirmPassword: '',
  })
  const [loginForm, setLoginForm] = useState({
    username: '',
    password: '',
  })
  const [message, setMessage] = useState<string>('')
  const [homeNotice, setHomeNotice] = useState<string>('')
  const [loggedInUser, setLoggedInUser] = useState<string | null>(null)
  const [tasks, setTasks] = useState<Task[]>([])
  const [friendTaskForm, setFriendTaskForm] = useState({
    friend: '',
    content: '',
    progress: '',
    date: '',
    time: '',
    rewardDescription: '',
    rewardCoins: '',
  })
  const [friendSearch, setFriendSearch] = useState('')
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false)
  const [taskVersion, setTaskVersion] = useState(0)
  const [homeSection, setHomeSection] = useState<
    'dashboard' | 'assignedReview' | 'receivedReview'
  >('dashboard')

  const isRegisterDisabled = useMemo(() => {
    const { username, password, confirmPassword } = registerForm
    return (
      !username.trim() ||
      password.length < 4 ||
      password !== confirmPassword
    )
  }, [registerForm])

  const currentUser = useMemo(
    () => users.find((user) => user.username === loggedInUser) ?? null,
    [users, loggedInUser],
  )

  const selectedTask = useMemo(
    () => tasks.find((task) => task.id === selectedTaskId) ?? null,
    [tasks, selectedTaskId],
  )
  const assignedTasks = useMemo<AssignedTask[]>(() => {
    if (!loggedInUser) return []
    const entries: AssignedTask[] = []
    users.forEach((user) => {
      const userTasks = loadTasksForUser(user.username)
      userTasks.forEach((task) => {
        if (task.from === loggedInUser) {
          entries.push({ to: user.username, task })
        }
      })
    })
    return entries
  }, [loggedInUser, users, taskVersion])

  const getStatusWeight = (task: Task) => {
    if (!task.accepted) return 0
    if (!task.completed) return 1
    return 2
  }

  const sortedAssignedTasks = useMemo(
    () =>
      [...assignedTasks].sort(
        (a, b) => getStatusWeight(a.task) - getStatusWeight(b.task),
      ),
    [assignedTasks],
  )

  const sortedReceivedTasks = useMemo(
    () => [...tasks].sort((a, b) => getStatusWeight(a) - getStatusWeight(b)),
    [tasks],
  )

  const assignedPreview = sortedAssignedTasks.slice(0, 3)
  const receivedPreview = sortedReceivedTasks.slice(0, 3)

  const renderAssignedCards = (entries: AssignedTask[]) => (
    <div className="task-grid">
      {entries.map(({ task, to }) => {
        const timeMeta = getTimeMeta(task)
        return (
          <article key={`${to}-${task.id}`} className="task-card assigned-card">
            <header>
              <div>
                <p className="task-from">派发给 {to}</p>
                <h4 className={task.completed ? 'done' : ''}>{task.content}</h4>
              </div>
            <div className="task-status-group">
              {!task.accepted && (
                <span className="task-badge warning">待接受</span>
              )}
              {task.accepted && !task.completed && (
                <span className="task-badge info">进行中</span>
              )}
              {task.completed && (
                <span className="task-badge success">已完成</span>
              )}
            </div>
          </header>
          <dl>
            <div>
              <dt>进度</dt>
              <dd>{task.progress || '未开始'}</dd>
            </div>
            <div>
              <dt>奖励</dt>
              <dd>{describeReward(task)}</dd>
            </div>
            <div>
              <dt>时间</dt>
              <dd>
                {task.time ? new Date(task.time).toLocaleString() : '未设置'}
              </dd>
            </div>
          </dl>
          <div className={`time-pill ${timeMeta.tone}`}>{timeMeta.label}</div>
          <div className="assigned-actions">
            <button
              type="button"
              disabled={!task.accepted || task.completed}
              onClick={() => handleCompleteAssignedTask(to, task.id)}
            >
              标记完成
            </button>
            <button
              type="button"
              onClick={() => handleDeleteAssignedTask(to, task.id)}
            >
              删除
            </button>
          </div>
          </article>
        )
      })}
    </div>
  )

  const renderReceivedCards = (list: Task[]) => (
    <div className="task-grid">
      {list.map((task) => {
        const timeMeta = getTimeMeta(task)
        return (
          <article
            key={task.id}
            className={`task-card${selectedTaskId === task.id ? ' active' : ''}`}
            onClick={() => {
              setSelectedTaskId(task.id)
              setIsTaskModalOpen(true)
            }}
          >
            <header>
              <div>
                <p className="task-from">
                  来自 {task.from === loggedInUser ? '我自己' : task.from}
                </p>
                <h4 className={task.completed ? 'done' : ''}>{task.content}</h4>
              </div>
              <div className="task-status-group">
                {!task.accepted && (
                  <span className="task-badge warning">待接受</span>
                )}
                {task.accepted && !task.completed && (
                  <span className="task-badge info">进行中</span>
                )}
                {task.completed && (
                  <span className="task-badge success">已完成</span>
                )}
              </div>
            </header>
            <dl>
              <div>
                <dt>进度</dt>
                <dd>{task.progress || '未开始'}</dd>
              </div>
              <div>
                <dt>奖励</dt>
                <dd>{describeReward(task)}</dd>
              </div>
              <div>
                <dt>时间</dt>
                <dd>
                  {task.time ? new Date(task.time).toLocaleString() : '未设置'}
                </dd>
              </div>
            </dl>
            <div className={`time-pill ${timeMeta.tone}`}>{timeMeta.label}</div>
          </article>
        )
      })}
    </div>
  )

  const updateUsers = (updater: (prev: StoredUser[]) => StoredUser[]) => {
    setUsers((prev) => {
      const next = updater(prev).map(normalizeUser)
      persistUsers(next)
      return next
    })
  }

  const bumpTaskVersion = () => setTaskVersion((prev) => prev + 1)

  const awardCoins = (username: string, amount: number) => {
    if (!amount) return
    updateUsers((prev) =>
      prev.map((user) =>
        user.username === username
          ? { ...user, coins: user.coins + amount }
          : user,
      ),
    )
  }

  const handleRegister = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setMessage('')
    const username = registerForm.username.trim()
    const { password, confirmPassword } = registerForm

    if (!username || !password) {
      setMessage('请填写完整的用户名和密码。')
      return
    }

    if (password !== confirmPassword) {
      setMessage('两次输入的密码不一致。')
      return
    }

    if (users.some((user) => user.username === username)) {
      setMessage('这个用户名已经被注册了。')
      return
    }

    const nextUsers = [
      ...users,
      {
        username,
        password,
        friends: [],
        incomingRequests: [],
        outgoingRequests: [],
        coins: 0,
      },
    ]
    setUsers(nextUsers)
    persistUsers(nextUsers)
    setRegisterForm({ username: '', password: '', confirmPassword: '' })
    setView('login')
    setMessage('注册成功，现在可以登录啦！')
  }

  const handleLogin = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setMessage('')

    const username = loginForm.username.trim()
    const password = loginForm.password

    const targetUser = users.find((user) => user.username === username)
    if (!targetUser || targetUser.password !== password) {
      setMessage('用户名或密码错误。')
      return
    }

    setLoggedInUser(username)
    setMessage('')
    setHomeNotice('')
  }

useEffect(() => {
  if (!loggedInUser) {
    setTasks([])
    return
  }
  setTasks(loadTasksForUser(loggedInUser))
}, [loggedInUser])

useEffect(() => {
  if (!loggedInUser) return
  persistTasksForUser(loggedInUser, tasks)
  setSelectedTaskId((prev) => {
    const stillExists = prev && tasks.some((task) => task.id === prev)
    if (!stillExists) setIsTaskModalOpen(false)
    return stillExists ? prev : null
  })
  bumpTaskVersion()
}, [loggedInUser, tasks])

  useEffect(() => {
    if (!currentUser) {
      setFriendTaskForm((prev) => ({ ...prev, friend: '' }))
      return
    }
    setFriendTaskForm((prev) => {
      if (prev.friend && currentUser.friends.includes(prev.friend)) {
        return prev
      }
      return { ...prev, friend: currentUser.friends[0] ?? '' }
    })
  }, [currentUser])

  const addTaskForUser = (username: string, task: Task) => {
    const existing = loadTasksForUser(username)
    const updated = [...existing, task]
    persistTasksForUser(username, updated)
    if (username === loggedInUser) {
      setTasks(updated)
    }
    bumpTaskVersion()
  }

  const handleAssignTaskToFriend = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setHomeNotice('')
    if (!loggedInUser || !currentUser) return

    const friend = friendTaskForm.friend
    if (!friend) {
      setHomeNotice('请选择一个好友。')
      return
    }

    if (!currentUser.friends.includes(friend)) {
      setHomeNotice('请选择有效的好友。')
      return
    }

    const content = friendTaskForm.content.trim()
    if (!content) {
      setHomeNotice('任务内容不能为空。')
      return
    }

    const rewardDescription = friendTaskForm.rewardDescription.trim()
    const rewardCoins = Number(friendTaskForm.rewardCoins)
    if (Number.isNaN(rewardCoins) || rewardCoins < 0) {
      setHomeNotice('金币奖励必须是 0 或以上的数字。')
      return
    }

    let targetTime = ''
    if (friendTaskForm.date) {
      try {
        const timePart = friendTaskForm.time || '00:00'
        const composed = new Date(`${friendTaskForm.date}T${timePart}`)
        if (!Number.isNaN(composed.getTime())) {
          targetTime = composed.toISOString()
        }
      } catch {
        targetTime = ''
      }
    }

    const newTask: Task = {
      id: generateId(),
      content,
      progress: friendTaskForm.progress.trim() || '未开始',
      time: targetTime,
      rewardDescription,
      rewardCoins,
      completed: false,
      accepted: false,
      from: loggedInUser,
    }

    addTaskForUser(friend, newTask)
    setFriendTaskForm((prev) => ({
      ...prev,
      content: '',
      progress: '',
      date: '',
      time: '',
      rewardDescription: '',
      rewardCoins: '',
    }))
    setHomeNotice('任务已发送给好友。')
  }

  const handleRejectTask = (taskId: string) => {
    const target = tasks.find((task) => task.id === taskId)
    if (!target || target.accepted) {
      setHomeNotice('该任务已接受，无法拒绝。')
      return
    }
    setTasks((prev) => prev.filter((task) => task.id !== taskId))
    setSelectedTaskId((prev) => {
      if (prev === taskId) {
        setIsTaskModalOpen(false)
        return null
      }
      return prev
    })
    setHomeNotice('已拒绝此任务。')
  }

  const toggleView = (mode: ViewMode) => {
    setMessage('')
    setView(mode)
  }

  const handleSendFriendRequest = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setHomeNotice('')
    if (!loggedInUser || !currentUser) return

    const targetName = friendSearch.trim()
    if (!targetName) {
      setHomeNotice('请输入要查找的用户名。')
      return
    }

    if (targetName === loggedInUser) {
      setHomeNotice('不能添加自己为好友。')
      return
    }

    const targetUser = users.find((user) => user.username === targetName)
    if (!targetUser) {
      setHomeNotice('未找到该用户。')
      return
    }

    if (currentUser.friends.includes(targetName)) {
      setHomeNotice('你们已经是好友了。')
      return
    }

    if (currentUser.outgoingRequests.includes(targetName)) {
      setHomeNotice('已发送请求，等待对方同意。')
      return
    }

    if (currentUser.incomingRequests.includes(targetName)) {
      setHomeNotice('对方已经向你发送了请求，请先处理。')
      return
    }

    updateUsers((prev) =>
      prev.map((user) => {
        if (user.username === loggedInUser) {
          return {
            ...user,
            outgoingRequests: Array.from(
              new Set([...user.outgoingRequests, targetName]),
            ),
          }
        }
        if (user.username === targetName) {
          return {
            ...user,
            incomingRequests: Array.from(
              new Set([...user.incomingRequests, loggedInUser]),
            ),
          }
        }
        return user
      }),
    )

    setFriendSearch('')
    setHomeNotice('好友请求已发送。')
  }

  const handleRespondToRequest = (sender: string, accept: boolean) => {
    if (!loggedInUser) return
    setHomeNotice('')

    updateUsers((prev) =>
      prev.map((user) => {
        if (user.username === loggedInUser) {
          const filteredRequests = user.incomingRequests.filter(
            (name) => name !== sender,
          )
          const newFriends = accept
            ? Array.from(new Set([...user.friends, sender]))
            : user.friends
          return {
            ...user,
            incomingRequests: filteredRequests,
            friends: newFriends,
          }
        }

        if (user.username === sender) {
          const filteredOutgoing = user.outgoingRequests.filter(
            (name) => name !== loggedInUser,
          )
          const newFriends = accept
            ? Array.from(new Set([...user.friends, loggedInUser]))
            : user.friends
          return {
            ...user,
            outgoingRequests: filteredOutgoing,
            friends: newFriends,
          }
        }

        return user
      }),
    )

    setHomeNotice(accept ? '已同意好友请求。' : '已拒绝好友请求。')
  }

  const handleAcceptTask = (taskId: string) => {
    setTasks((prev) =>
      prev.map((task) =>
        task.id === taskId ? { ...task, accepted: true } : task,
      ),
    )
    setHomeNotice('任务已接受。')
  }

  const handleCompleteAssignedTask = (receiver: string, taskId: string) => {
    if (!loggedInUser) return
    const receiverTasks = loadTasksForUser(receiver)
    const targetTask = receiverTasks.find((task) => task.id === taskId)
    if (!targetTask) {
      setHomeNotice('未找到该任务。')
      return
    }
    if (!targetTask.accepted) {
      setHomeNotice('对方还未接受该任务。')
      return
    }
    if (targetTask.completed) {
      setHomeNotice('该任务已经处于完成状态。')
      return
    }
    let hasChanges = false
    const updated = receiverTasks.map((task) => {
      if (task.id !== taskId) return task
      hasChanges = true
      return { ...task, completed: true }
    })
    persistTasksForUser(receiver, updated)
    if (receiver === loggedInUser) {
      setTasks(updated)
    }
    if (hasChanges) {
      const coinsToAward = Math.max(0, targetTask.rewardCoins || 0)
      if (coinsToAward > 0) {
        awardCoins(receiver, coinsToAward)
        setHomeNotice(`${receiver} 完成任务，获得 ${coinsToAward} 枚金币！`)
      } else {
        setHomeNotice('已标记该任务完成（无金币奖励）。')
      }
    }
    bumpTaskVersion()
  }

  const handleDeleteAssignedTask = (receiver: string, taskId: string) => {
    const receiverTasks = loadTasksForUser(receiver)
    const updated = receiverTasks.filter((task) => task.id !== taskId)
    persistTasksForUser(receiver, updated)
    if (receiver === loggedInUser) {
      setTasks(updated)
    }
    setHomeNotice('已删除该任务。')
    bumpTaskVersion()
  }

  if (loggedInUser && currentUser && homeSection !== 'dashboard') {
    const reviewingAssigned = homeSection === 'assignedReview'
    const assignedEmptyText = '暂时没有派发的任务。'
    const receivedEmptyText = '还没有收到任务。'

    return (
      <div className="home-wrapper">
        <header className="home-top">
          <div className="profile-block">
            <div className="avatar">
              {loggedInUser.slice(0, 1).toUpperCase()}
            </div>
            <div className="profile-meta">
              <p className="welcome-label">欢迎回来</p>
              <h1>{loggedInUser}</h1>
            </div>
          </div>
          <div className="coin-display">
            <span>金币</span>
            <strong>{currentUser.coins}</strong>
          </div>
          <button
            className="logout-button"
            type="button"
            onClick={() => {
              setLoggedInUser(null)
              setLoginForm({ username: '', password: '' })
              setView('login')
              setMessage('')
              setHomeNotice('')
              setHomeSection('dashboard')
            }}
          >
            退出
          </button>
        </header>

        {homeNotice && <p className="home-notice">{homeNotice}</p>}

        <div className="home-card review-card">
          <div className="review-header">
            <div>
              <h2>
                {reviewingAssigned ? '我派发的全部任务' : '我收到的全部任务'}
              </h2>
              <span>
                {reviewingAssigned
                  ? `${sortedAssignedTasks.length} 项`
                  : `${sortedReceivedTasks.length} 项`}
              </span>
            </div>
            <button
              type="button"
              className="panel-link"
              onClick={() => setHomeSection('dashboard')}
            >
              返回
            </button>
          </div>
          {reviewingAssigned ? (
            sortedAssignedTasks.length === 0 ? (
              <p className="task-empty">{assignedEmptyText}</p>
            ) : (
              renderAssignedCards(sortedAssignedTasks)
            )
          ) : sortedReceivedTasks.length === 0 ? (
            <p className="task-empty">{receivedEmptyText}</p>
          ) : (
            renderReceivedCards(sortedReceivedTasks)
          )}
        </div>
      </div>
    )
  }

  if (loggedInUser && currentUser) {
    return (
      <div className="home-wrapper">
        <header className="home-top">
          <div className="profile-block">
            <div className="avatar">
              {loggedInUser.slice(0, 1).toUpperCase()}
            </div>
            <div className="profile-meta">
              <p className="welcome-label">欢迎回来</p>
              <h1>{loggedInUser}</h1>
            </div>
          </div>
          <div className="coin-display">
            <span>金币</span>
            <strong>{currentUser.coins}</strong>
          </div>
          <button
            className="logout-button"
            type="button"
            onClick={() => {
              setLoggedInUser(null)
              setLoginForm({ username: '', password: '' })
              setView('login')
              setMessage('')
              setHomeNotice('')
              setHomeSection('dashboard')
            }}
          >
            退出
          </button>
        </header>

        {homeNotice && <p className="home-notice">{homeNotice}</p>}

        <div className="home-card">
          <section className="friend-panel">
            <div className="friend-panel__head">
              <h2>好友</h2>
              <span>当前 {currentUser.friends.length} 位好友</span>
            </div>

            <form className="friend-search" onSubmit={handleSendFriendRequest}>
              <input
                value={friendSearch}
                onChange={(event) => setFriendSearch(event.target.value)}
                placeholder="输入用户名并发送好友请求"
              />
              <button type="submit">添加好友</button>
            </form>

            <div className="friend-lists">
              <div className="friend-requests">
                <h3>好友请求</h3>
                {currentUser.incomingRequests.length === 0 ? (
                  <p className="muted">暂时没有新的请求。</p>
                ) : (
                  <ul>
                    {currentUser.incomingRequests.map((request) => (
                      <li key={request}>
                        <span>{request}</span>
                        <div className="request-actions">
                          <button
                            type="button"
                            onClick={() => handleRespondToRequest(request, true)}
                          >
                            同意
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleRespondToRequest(request, false)
                            }
                          >
                            拒绝
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="friend-list">
                <h3>好友列表</h3>
                {currentUser.friends.length === 0 ? (
                  <p className="muted">还没有好友，试着搜索并添加一个吧。</p>
                ) : (
                  <ul>
                    {currentUser.friends.map((friend) => (
                      <li key={friend}>
                        <span>{friend}</span>
                        {currentUser.outgoingRequests.includes(friend) && (
                          <small>等待对方确认</small>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <form
              className="friend-task-form"
              onSubmit={handleAssignTaskToFriend}
            >
              <h3>给好友派发任务</h3>
              <label>
                选择好友
                <select
                  value={friendTaskForm.friend}
                  onChange={(event) =>
                    setFriendTaskForm((prev) => ({
                      ...prev,
                      friend: event.target.value,
                    }))
                  }
                >
                  {currentUser.friends.length === 0 && (
                    <option value="">暂无好友</option>
                  )}
                  {currentUser.friends.length > 0 && (
                    <>
                      <option value="">请选择好友</option>
                      {currentUser.friends.map((friend) => (
                        <option key={friend} value={friend}>
                          {friend}
                        </option>
                      ))}
                    </>
                  )}
                </select>
              </label>
              <label>
                任务内容
                <input
                  value={friendTaskForm.content}
                  onChange={(event) =>
                    setFriendTaskForm((prev) => ({
                      ...prev,
                      content: event.target.value,
                    }))
                  }
                  placeholder="例如：完成周报"
                />
              </label>
              <label>
                任务进度
                <input
                  value={friendTaskForm.progress}
                  onChange={(event) =>
                    setFriendTaskForm((prev) => ({
                      ...prev,
                      progress: event.target.value,
                    }))
                  }
                  placeholder="未开始 / 50% / 已完成"
                />
              </label>
              <label>
                截止日期
                <input
                  type="date"
                  value={friendTaskForm.date}
                  onChange={(event) =>
                    setFriendTaskForm((prev) => ({
                      ...prev,
                      date: event.target.value,
                    }))
                  }
                />
              </label>
              <label>
                截止时间
                <input
                  type="time"
                  value={friendTaskForm.time}
                  onChange={(event) =>
                    setFriendTaskForm((prev) => ({
                      ...prev,
                      time: event.target.value,
                    }))
                  }
                  placeholder="例如：18:00"
                />
              </label>
              <label>
                奖励描述
                <input
                  value={friendTaskForm.rewardDescription}
                  onChange={(event) =>
                    setFriendTaskForm((prev) => ({
                      ...prev,
                      rewardDescription: event.target.value,
                    }))
                  }
                  placeholder="奖励描述，例如：奶茶"
                />
              </label>
              <label>
                奖励金币
                <input
                  type="number"
                  min="0"
                  value={friendTaskForm.rewardCoins}
                  onChange={(event) =>
                    setFriendTaskForm((prev) => ({
                      ...prev,
                      rewardCoins: event.target.value,
                    }))
                  }
                  placeholder="例如：5"
                />
              </label>
              <button
                type="submit"
                disabled={
                  !friendTaskForm.friend || !friendTaskForm.content.trim()
                }
              >
                派发任务
              </button>
            </form>
          </section>

          <section className="assigned-panel">
            <div className="task-panel__head">
              <div>
                <h2>我派发的任务</h2>
                <span>{assignedTasks.length} 项</span>
              </div>
              <button
                type="button"
                className="panel-link"
                onClick={() => setHomeSection('assignedReview')}
                disabled={assignedTasks.length === 0}
              >
                Review All
              </button>
            </div>
            {assignedPreview.length === 0 ? (
              <p className="task-empty">暂时没有派发的任务。</p>
            ) : (
              renderAssignedCards(assignedPreview)
            )}
          </section>

          <section className="task-panel">
            <div className="task-panel__head">
              <div>
                <h2>收到的任务</h2>
                <span>{tasks.length} 项</span>
              </div>
              <button
                type="button"
                className="panel-link"
                onClick={() => setHomeSection('receivedReview')}
                disabled={tasks.length === 0}
              >
                Review All
              </button>
            </div>
            {receivedPreview.length === 0 ? (
              <p className="task-empty">还没有任务，先添加一个吧。</p>
            ) : (
              renderReceivedCards(receivedPreview)
            )}
          </section>
        </div>
        {isTaskModalOpen && selectedTask && (
          <div
            className="task-modal__overlay"
            onClick={() => setIsTaskModalOpen(false)}
          >
            <div
              className="task-modal"
              onClick={(event) => event.stopPropagation()}
            >
              <button
                className="task-modal__close"
                type="button"
                onClick={() => setIsTaskModalOpen(false)}
                aria-label="关闭"
              >
                ×
              </button>
              <p className="task-from">
                来自{' '}
                {selectedTask.from === loggedInUser ? '我自己' : selectedTask.from}
              </p>
              <h3 className={selectedTask.completed ? 'done' : ''}>
                {selectedTask.content}
              </h3>
              <div className="task-modal__meta">
                <p>
                  <strong>任务进度：</strong>
                  {selectedTask.progress || '未开始'}
                </p>
                <p>
                  <strong>任务时间：</strong>
                  {selectedTask.time
                    ? new Date(selectedTask.time).toLocaleString()
                    : '未设置'}
                </p>
                <p>
                  <strong>任务奖励：</strong>
                  {describeReward(selectedTask)}
                </p>
              </div>
              <div className="task-modal__actions">
                {!selectedTask.accepted ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleAcceptTask(selectedTask.id)}
                    >
                      接受任务
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRejectTask(selectedTask.id)}
                    >
                      拒绝任务
                    </button>
                  </>
                ) : (
                  <p className="muted modal-hint">
                    已接受任务，请等待任务发布者标记完成。
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="auth-wrapper">
      <div className="auth-card">
        <div className="auth-tabs">
          <button
            className={view === 'register' ? 'active' : ''}
            onClick={() => toggleView('register')}
            type="button"
          >
            注册
          </button>
          <button
            className={view === 'login' ? 'active' : ''}
            onClick={() => toggleView('login')}
            type="button"
          >
            登录
          </button>
        </div>

        {message && <p className="auth-message">{message}</p>}

        {view === 'register' ? (
          <form className="auth-form" onSubmit={handleRegister}>
            <label>
              用户名
              <input
                value={registerForm.username}
                onChange={(event) =>
                  setRegisterForm((prev) => ({
                    ...prev,
                    username: event.target.value,
                  }))
                }
                placeholder="请输入用户名"
              />
            </label>
            <label>
              密码
              <input
                type="password"
                value={registerForm.password}
                onChange={(event) =>
                  setRegisterForm((prev) => ({
                    ...prev,
                    password: event.target.value,
                  }))
                }
                placeholder="至少 4 位字符"
              />
            </label>
            <label>
              确认密码
              <input
                type="password"
                value={registerForm.confirmPassword}
                onChange={(event) =>
                  setRegisterForm((prev) => ({
                    ...prev,
                    confirmPassword: event.target.value,
                  }))
                }
                placeholder="请再次输入密码"
              />
            </label>
            <button type="submit" disabled={isRegisterDisabled}>
              注册并保存
            </button>
          </form>
        ) : (
          <form className="auth-form" onSubmit={handleLogin}>
            <label>
              用户名
              <input
                value={loginForm.username}
                onChange={(event) =>
                  setLoginForm((prev) => ({
                    ...prev,
                    username: event.target.value,
                  }))
                }
                placeholder="请输入用户名"
              />
            </label>
            <label>
              密码
              <input
                type="password"
                value={loginForm.password}
                onChange={(event) =>
                  setLoginForm((prev) => ({
                    ...prev,
                    password: event.target.value,
                  }))
                }
                placeholder="请输入密码"
              />
            </label>
            <button type="submit">登录</button>
          </form>
        )}
      </div>
    </div>
  )
}

export default App
