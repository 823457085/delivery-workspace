import fs from 'node:fs/promises'
import path from 'node:path'
import type { GoDayDetail, GoDaySummary } from './types.js'

export const GO_SANDBOX_SNAPSHOTS: Record<string, Record<string, string>> = {
  day1: {
    'go.mod': 'module example.com/taskmgr\n\ngo 1.22\n',
    'main.go':
      'package main\n\nimport "fmt"\n\n// AppName 定义程序名称常量\nconst AppName = "TaskMgr 命令行任务管理"\n\n// formatTask 将单个任务的字段格式化为易读的单行字符串\nfunc formatTask(id int, title string, done bool) string {\n\tstatus := "[ ] 待办"\n\tif done {\n\t\tstatus = "[x] 已完成"\n\t}\n\treturn fmt.Sprintf("#%d %s - %s", id, status, title)\n}\n\n// calcProgress 计算未完成数量并返回进度评价（演示多返回值函数）\nfunc calcProgress(total int, doneCount int) (int, string) {\n\tpending := total - doneCount\n\tswitch {\n\tcase total == 0:\n\t\treturn 0, "暂无任务，快去添加第一条任务吧！"\n\tcase pending == 0:\n\t\treturn 0, "太棒了，所有任务均已完成！"\n\tcase doneCount == 0:\n\t\treturn pending, "万事开头难，先完成手头第一件事吧！"\n\tdefault:\n\t\treturn pending, "进展顺利，继续保持！"\n\t}\n}\n\nfunc main() {\n\tfmt.Println("====================================")\n\tfmt.Println("欢迎使用", AppName)\n\tfmt.Println("====================================")\n\n\ttotalTasks := 3\n\tdoneCount := 0\n\n\t// 使用 for 循环模拟遍历 3 条任务（第 2 天我们将改用切片和结构体存储）\n\tfor id := 1; id <= totalTasks; id++ {\n\t\tvar title string\n\t\tvar done bool\n\n\t\tswitch id {\n\t\tcase 1:\n\t\t\ttitle = "安装 Go 开发环境并运行第一个程序"\n\t\t\tdone = true\n\t\tcase 2:\n\t\t\ttitle = "学习 Go 变量、循环与多返回值函数"\n\t\t\tdone = true\n\t\tcase 3:\n\t\t\ttitle = "完成第 1 天课后练习"\n\t\t\tdone = false\n\t\t}\n\n\t\tif done {\n\t\t\tdoneCount++\n\t\t}\n\n\t\tline := formatTask(id, title, done)\n\t\tfmt.Println(line)\n\t}\n\n\tpending, comment := calcProgress(totalTasks, doneCount)\n\tfmt.Println("------------------------------------")\n\tfmt.Printf("统计：共 %d 项，已完成 %d 项，待办 %d 项\\n", totalTasks, doneCount, pending)\n\tfmt.Println("提示：", comment)\n}\n'
  },
  day2: {
    'go.mod': 'module example.com/taskmgr\n\ngo 1.22\n',
    'main.go':
      'package main\n\nimport "fmt"\n\n// Task 表示单条任务的数据结构\ntype Task struct {\n\tID    int\n\tTitle string\n\tDone  bool\n}\n\n// TaskManager 在内存中管理任务切片与下一个自增 ID\ntype TaskManager struct {\n\ttasks  []Task\n\tnextID int\n}\n\n// newTaskManager 创建并初始化一个 TaskManager 指针\nfunc newTaskManager() *TaskManager {\n\treturn &TaskManager{\n\t\ttasks:  make([]Task, 0),\n\t\tnextID: 1,\n\t}\n}\n\n// addTask 新增一条任务（注意 m 必须是指针 *TaskManager，否则对 tasks 和 nextID 的修改不会生效）\nfunc addTask(m *TaskManager, title string) Task {\n\tt := Task{\n\t\tID:    m.nextID,\n\t\tTitle: title,\n\t\tDone:  false,\n\t}\n\tm.tasks = append(m.tasks, t)\n\tm.nextID++\n\treturn t\n}\n\n// listTasks 返回当前所有任务\nfunc listTasks(m *TaskManager) []Task {\n\treturn m.tasks\n}\n\n// completeTask 根据 ID 查找任务并标记为已完成，成功返回 true，未找到返回 false\nfunc completeTask(m *TaskManager, id int) bool {\n\t// 注意：for _, t := range m.tasks 中的 t 是元素的拷贝！\n\t// 要修改原切片中的元素，必须通过下标 m.tasks[i] 修改\n\tfor i := range m.tasks {\n\t\tif m.tasks[i].ID == id {\n\t\t\tm.tasks[i].Done = true\n\t\t\treturn true\n\t\t}\n\t}\n\treturn false\n}\n\n// deleteTask 根据 ID 删除任务，成功返回 true，未找到返回 false\nfunc deleteTask(m *TaskManager, id int) bool {\n\tfor i, t := range m.tasks {\n\t\tif t.ID == id {\n\t\t\t// 将第 i 个元素前后的切片拼接起来，实现删除\n\t\t\tm.tasks = append(m.tasks[:i], m.tasks[i+1:]...)\n\t\t\treturn true\n\t\t}\n\t}\n\treturn false\n}\n\n// printTasks 辅助打印当前任务列表\nfunc printTasks(stepName string, tasks []Task) {\n\tfmt.Printf("\\n--- %s（共 %d 条）---\\n", stepName, len(tasks))\n\tif len(tasks) == 0 {\n\t\tfmt.Println("（空）")\n\t\treturn\n\t}\n\tfor _, t := range tasks {\n\t\tstatus := "[ ] 待办"\n\t\tif t.Done {\n\t\t\tstatus = "[x] 已完成"\n\t\t}\n\t\tfmt.Printf("#%d %s %s\\n", t.ID, status, t.Title)\n\t}\n}\n\nfunc main() {\n\tmanager := newTaskManager()\n\n\t// 1. 新增 3 条任务\n\taddTask(manager, "学习 Go 切片与底层数组机制")\n\taddTask(manager, "理解结构体与指针传递")\n\taddTask(manager, "清理临时测试任务")\n\tprintTasks("1. 新增 3 条任务后", listTasks(manager))\n\n\t// 2. 将第 1 条任务标记为完成\n\tok := completeTask(manager, 1)\n\tfmt.Printf("\\n操作：标记任务 #1 完成 -> 结果: %v\\n", ok)\n\tprintTasks("2. 完成任务 #1 后", listTasks(manager))\n\n\t// 3. 删除第 3 条任务，并尝试删除不存在的第 99 条任务\n\tdelOk1 := deleteTask(manager, 3)\n\tdelOk2 := deleteTask(manager, 99)\n\tfmt.Printf("\\n操作：删除任务 #3 -> 结果: %v | 删除任务 #99 -> 结果: %v\\n", delOk1, delOk2)\n\tprintTasks("3. 删除任务 #3 后", listTasks(manager))\n}\n'
  },
  day3: {
    'go.mod': 'module example.com/taskmgr\n\ngo 1.22\n',
    'main.go':
      'package main\n\nimport (\n\t"errors"\n\t"fmt"\n\n\t"example.com/taskmgr/task"\n)\n\nfunc main() {\n\t// 使用 defer 注册函数退出前的收尾提示\n\tdefer fmt.Println("\\n[defer] main 函数执行完毕，程序安全退出。")\n\n\t// 第 3 天暂传 nil，使用纯内存模式\n\tmgr, err := task.NewManager(nil)\n\tif err != nil {\n\t\tfmt.Println("初始化失败:", err)\n\t\treturn\n\t}\n\n\t// 1. 正常添加两条任务\n\tt1, err := mgr.Add("重构代码到独立的 task 子包")\n\tif err != nil {\n\t\tfmt.Println("添加失败:", err)\n\t\treturn\n\t}\n\tt2, _ := mgr.Add("学习 error 显式处理与 errors.Is")\n\tfmt.Printf("成功添加任务: #%d [%s], #%d [%s]\\n", t1.ID, t1.Title, t2.ID, t2.Title)\n\n\t// 2. 故意传入空白标题，验证错误拦截\n\t_, err = mgr.Add("   ")\n\tif errors.Is(err, task.ErrInvalidTitle) {\n\t\tfmt.Println("预期内拦截到无效输入:", err)\n\t}\n\n\t// 3. 正常完成任务 #1，并故意尝试完成不存在的任务 #99\n\tdoneTask, err := mgr.Complete(1)\n\tif err == nil {\n\t\tfmt.Printf("任务 #%d 已标记完成 (Done=%v)\\n", doneTask.ID, doneTask.Done)\n\t}\n\n\t_, err = mgr.Complete(99)\n\tif errors.Is(err, task.ErrNotFound) {\n\t\tfmt.Println("预期内拦截到未找到错误:", err)\n\t}\n\n\t// 4. 打印最终任务列表\n\tfmt.Println("\\n当前任务列表：")\n\tfor _, t := range mgr.List() {\n\t\tfmt.Printf("- #%d [Done=%v] %s\\n", t.ID, t.Done, t.Title)\n\t}\n}\n',
    'task/task.go':
      'package task\n\nimport (\n\t"errors"\n\t"fmt"\n\t"strings"\n)\n\n// 定义导出的哨兵错误，供调用方使用 errors.Is 进行判断\nvar (\n\tErrNotFound     = errors.New("任务不存在")\n\tErrInvalidTitle = errors.New("任务标题不能为空")\n)\n\n// Task 表示单条任务（字段首字母大写，确保包外可访问）\ntype Task struct {\n\tID    int\n\tTitle string\n\tDone  bool\n}\n\n// Storage 定义任务持久化的最小契约接口\n// 第 3 天可传入 nil 表示仅使用内存；第 4 天我们将提供 JSON 文件实现\ntype Storage interface {\n\tLoad() ([]Task, error)\n\tSave(tasks []Task) error\n}\n\n// Manager 负责管理任务的增删改查（内部字段小写私有，防止外部直接篡改）\ntype Manager struct {\n\ttasks   []Task\n\tnextID  int\n\tstorage Storage\n}\n\n// NewManager 创建并初始化任务管理器\n// 如果传入了非 nil 的 storage，则自动从中加载已有任务并计算下一个自增 ID\nfunc NewManager(storage Storage) (*Manager, error) {\n\tloaded := make([]Task, 0)\n\tif storage != nil {\n\t\tvar err error\n\t\tloaded, err = storage.Load()\n\t\tif err != nil {\n\t\t\treturn nil, fmt.Errorf("初始化加载任务失败: %w", err)\n\t\t}\n\t}\n\n\tnextID := 1\n\tfor _, t := range loaded {\n\t\tif t.ID >= nextID {\n\t\t\tnextID = t.ID + 1\n\t\t}\n\t}\n\n\treturn &Manager{\n\t\ttasks:   loaded,\n\t\tnextID:  nextID,\n\t\tstorage: storage,\n\t}, nil\n}\n\n// save 是包内私有辅助方法：当配置了 storage 时触发持久化保存\nfunc (m *Manager) save() error {\n\tif m.storage == nil {\n\t\treturn nil\n\t}\n\tif err := m.storage.Save(m.tasks); err != nil {\n\t\treturn fmt.Errorf("保存任务数据失败: %w", err)\n\t}\n\treturn nil\n}\n\n// Add 校验标题并新增一条任务\nfunc (m *Manager) Add(title string) (Task, error) {\n\tcleanTitle := strings.TrimSpace(title)\n\tif cleanTitle == "" {\n\t\treturn Task{}, ErrInvalidTitle\n\t}\n\n\tnewTask := Task{\n\t\tID:    m.nextID,\n\t\tTitle: cleanTitle,\n\t\tDone:  false,\n\t}\n\tm.tasks = append(m.tasks, newTask)\n\tm.nextID++\n\n\tif err := m.save(); err != nil {\n\t\treturn Task{}, err\n\t}\n\treturn newTask, nil\n}\n\n// List 返回当前所有任务的副本切片，防止外部修改内部切片\nfunc (m *Manager) List() []Task {\n\tresult := make([]Task, len(m.tasks))\n\tcopy(result, m.tasks)\n\treturn result\n}\n\n// Complete 根据 ID 将任务标记为已完成\nfunc (m *Manager) Complete(id int) (Task, error) {\n\tfor i := range m.tasks {\n\t\tif m.tasks[i].ID == id {\n\t\t\tm.tasks[i].Done = true\n\t\t\tif err := m.save(); err != nil {\n\t\t\t\treturn Task{}, err\n\t\t\t}\n\t\t\treturn m.tasks[i], nil\n\t\t}\n\t}\n\treturn Task{}, fmt.Errorf("完成任务 (ID=%d) 失败: %w", id, ErrNotFound)\n}\n\n// Delete 根据 ID 删除任务\nfunc (m *Manager) Delete(id int) error {\n\tfor i, t := range m.tasks {\n\t\tif t.ID == id {\n\t\t\tm.tasks = append(m.tasks[:i], m.tasks[i+1:]...)\n\t\t\treturn m.save()\n\t\t}\n\t}\n\treturn fmt.Errorf("删除任务 (ID=%d) 失败: %w", id, ErrNotFound)\n}\n'
  },
  day4: {
    'go.mod': 'module example.com/taskmgr\n\ngo 1.22\n',
    'main.go':
      'package main\n\nimport (\n\t"fmt"\n\t"os"\n\t"strconv"\n\t"strings"\n\n\t"example.com/taskmgr/task"\n)\n\nconst defaultDataFile = "tasks.json"\n\nfunc printUsage() {\n\tfmt.Println("用法:")\n\tfmt.Println("  go run . add <任务标题>    新增任务")\n\tfmt.Println("  go run . list              查看所有任务")\n\tfmt.Println("  go run . done <任务ID>     将任务标记为已完成")\n\tfmt.Println("  go run . delete <任务ID>   删除指定任务")\n}\n\nfunc main() {\n\tstorage := task.NewFileStorage(defaultDataFile)\n\tmgr, err := task.NewManager(storage)\n\tif err != nil {\n\t\tfmt.Fprintf(os.Stderr, "启动失败: %v\\n", err)\n\t\tos.Exit(1)\n\t}\n\n\tif len(os.Args) < 2 {\n\t\tprintUsage()\n\t\treturn\n\t}\n\n\tcmd := os.Args[1]\n\tswitch cmd {\n\tcase "add":\n\t\ttitle := strings.Join(os.Args[2:], " ")\n\t\tt, err := mgr.Add(title)\n\t\tif err != nil {\n\t\t\tfmt.Fprintf(os.Stderr, "新增失败: %v\\n", err)\n\t\t\tos.Exit(1)\n\t\t}\n\t\tfmt.Printf("已新增任务 #%d: %s\\n", t.ID, t.Title)\n\n\tcase "list":\n\t\ttasks := mgr.List()\n\t\tif len(tasks) == 0 {\n\t\t\tfmt.Println("当前没有任何任务。")\n\t\t\treturn\n\t\t}\n\t\tfor _, t := range tasks {\n\t\t\tstatus := "[ ]"\n\t\t\tif t.Done {\n\t\t\t\tstatus = "[x]"\n\t\t\t}\n\t\t\tfmt.Printf("#%d %s %s\\n", t.ID, status, t.Title)\n\t\t}\n\n\tcase "done":\n\t\tif len(os.Args) < 3 {\n\t\t\tfmt.Fprintln(os.Stderr, "请提供要完成的任务 ID，例如: go run . done 1")\n\t\t\tos.Exit(1)\n\t\t}\n\t\tid, err := strconv.Atoi(os.Args[2])\n\t\tif err != nil {\n\t\t\tfmt.Fprintf(os.Stderr, "无效的任务 ID %q: 必须是整数\\n", os.Args[2])\n\t\t\tos.Exit(1)\n\t\t}\n\t\tt, err := mgr.Complete(id)\n\t\tif err != nil {\n\t\t\tfmt.Fprintf(os.Stderr, "操作失败: %v\\n", err)\n\t\t\tos.Exit(1)\n\t\t}\n\t\tfmt.Printf("已完成任务 #%d: %s\\n", t.ID, t.Title)\n\n\tcase "delete":\n\t\tif len(os.Args) < 3 {\n\t\t\tfmt.Fprintln(os.Stderr, "请提供要删除的任务 ID，例如: go run . delete 1")\n\t\t\tos.Exit(1)\n\t\t}\n\t\tid, err := strconv.Atoi(os.Args[2])\n\t\tif err != nil {\n\t\t\tfmt.Fprintf(os.Stderr, "无效的任务 ID %q: 必须是整数\\n", os.Args[2])\n\t\t\tos.Exit(1)\n\t\t}\n\t\tif err := mgr.Delete(id); err != nil {\n\t\t\tfmt.Fprintf(os.Stderr, "操作失败: %v\\n", err)\n\t\t\tos.Exit(1)\n\t\t}\n\t\tfmt.Printf("已删除任务 #%d\\n", id)\n\n\tdefault:\n\t\tfmt.Fprintf(os.Stderr, "未知命令: %s\\n", cmd)\n\t\tprintUsage()\n\t\tos.Exit(1)\n\t}\n}\n',
    'task/task.go':
      'package task\n\nimport (\n\t"errors"\n\t"fmt"\n\t"strings"\n)\n\nvar (\n\tErrNotFound     = errors.New("任务不存在")\n\tErrInvalidTitle = errors.New("任务标题不能为空")\n)\n\n// Task 表示单条任务，带有 JSON 序列化标签\ntype Task struct {\n\tID    int    `json:"id"`\n\tTitle string `json:"title"`\n\tDone  bool   `json:"done"`\n}\n\n// Storage 定义任务持久化的最小契约接口\ntype Storage interface {\n\tLoad() ([]Task, error)\n\tSave(tasks []Task) error\n}\n\n// Manager 负责管理任务的增删改查\ntype Manager struct {\n\ttasks   []Task\n\tnextID  int\n\tstorage Storage\n}\n\n// NewManager 创建并初始化任务管理器\nfunc NewManager(storage Storage) (*Manager, error) {\n\tloaded := make([]Task, 0)\n\tif storage != nil {\n\t\tvar err error\n\t\tloaded, err = storage.Load()\n\t\tif err != nil {\n\t\t\treturn nil, fmt.Errorf("初始化加载任务失败: %w", err)\n\t\t}\n\t}\n\n\tnextID := 1\n\tfor _, t := range loaded {\n\t\tif t.ID >= nextID {\n\t\t\tnextID = t.ID + 1\n\t\t}\n\t}\n\n\treturn &Manager{\n\t\ttasks:   loaded,\n\t\tnextID:  nextID,\n\t\tstorage: storage,\n\t}, nil\n}\n\nfunc (m *Manager) save() error {\n\tif m.storage == nil {\n\t\treturn nil\n\t}\n\tif err := m.storage.Save(m.tasks); err != nil {\n\t\treturn fmt.Errorf("保存任务数据失败: %w", err)\n\t}\n\treturn nil\n}\n\nfunc (m *Manager) Add(title string) (Task, error) {\n\tcleanTitle := strings.TrimSpace(title)\n\tif cleanTitle == "" {\n\t\treturn Task{}, ErrInvalidTitle\n\t}\n\n\tnewTask := Task{\n\t\tID:    m.nextID,\n\t\tTitle: cleanTitle,\n\t\tDone:  false,\n\t}\n\tm.tasks = append(m.tasks, newTask)\n\tm.nextID++\n\n\tif err := m.save(); err != nil {\n\t\treturn Task{}, err\n\t}\n\treturn newTask, nil\n}\n\nfunc (m *Manager) List() []Task {\n\tresult := make([]Task, len(m.tasks))\n\tcopy(result, m.tasks)\n\treturn result\n}\n\nfunc (m *Manager) Complete(id int) (Task, error) {\n\tfor i := range m.tasks {\n\t\tif m.tasks[i].ID == id {\n\t\t\tm.tasks[i].Done = true\n\t\t\tif err := m.save(); err != nil {\n\t\t\t\treturn Task{}, err\n\t\t\t}\n\t\t\treturn m.tasks[i], nil\n\t\t}\n\t}\n\treturn Task{}, fmt.Errorf("完成任务 (ID=%d) 失败: %w", id, ErrNotFound)\n}\n\nfunc (m *Manager) Delete(id int) error {\n\tfor i, t := range m.tasks {\n\t\tif t.ID == id {\n\t\t\tm.tasks = append(m.tasks[:i], m.tasks[i+1:]...)\n\t\t\treturn m.save()\n\t\t}\n\t}\n\treturn fmt.Errorf("删除任务 (ID=%d) 失败: %w", id, ErrNotFound)\n}\n',
    'task/file_storage.go':
      'package task\n\nimport (\n\t"bytes"\n\t"encoding/json"\n\t"errors"\n\t"fmt"\n\t"os"\n)\n\n// FileStorage 实现 Storage 接口，将任务列表持久化到 JSON 文件\ntype FileStorage struct {\n\tfilePath string\n}\n\n// NewFileStorage 创建基于指定文件路径的 JSON 存储实例\nfunc NewFileStorage(filePath string) *FileStorage {\n\treturn &FileStorage{filePath: filePath}\n}\n\n// Load 从 JSON 文件加载任务列表\n// - 若文件不存在或为空文件，返回空切片且不报错\n// - 若 JSON 内容损坏，返回明确错误以防止静默覆盖原文件\nfunc (s *FileStorage) Load() ([]Task, error) {\n\tdata, err := os.ReadFile(s.filePath)\n\tif err != nil {\n\t\tif errors.Is(err, os.ErrNotExist) {\n\t\t\treturn []Task{}, nil\n\t\t}\n\t\treturn nil, fmt.Errorf("读取任务文件 %s 失败: %w", s.filePath, err)\n\t}\n\n\tif len(bytes.TrimSpace(data)) == 0 {\n\t\treturn []Task{}, nil\n\t}\n\n\tvar tasks []Task\n\tif err := json.Unmarshal(data, &tasks); err != nil {\n\t\treturn nil, fmt.Errorf("解析任务文件 %s 的 JSON 内容失败(文件可能已损坏): %w", s.filePath, err)\n\t}\n\n\tif tasks == nil {\n\t\treturn []Task{}, nil\n\t}\n\treturn tasks, nil\n}\n\n// Save 将任务列表安全写入 JSON 文件\n// 采用“写临时文件 -> Sync 刷盘 -> 显式检查 Close 错误 -> Rename 原子替换”策略\nfunc (s *FileStorage) Save(tasks []Task) error {\n\tdata, err := json.MarshalIndent(tasks, "", "  ")\n\tif err != nil {\n\t\treturn fmt.Errorf("序列化任务列表为 JSON 失败: %w", err)\n\t}\n\tdata = append(data, \'\\n\')\n\n\ttmpPath := s.filePath + ".tmp"\n\tf, err := os.OpenFile(tmpPath, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0644)\n\tif err != nil {\n\t\treturn fmt.Errorf("创建临时文件 %s 失败: %w", tmpPath, err)\n\t}\n\n\t// 若后续步骤出错，确保关闭文件句柄并清理残留的临时文件\n\twriteErr := func() error {\n\t\tif _, err := f.Write(data); err != nil {\n\t\t\t_ = f.Close()\n\t\t\treturn fmt.Errorf("写入数据到临时文件 %s 失败: %w", tmpPath, err)\n\t\t}\n\t\tif err := f.Sync(); err != nil {\n\t\t\t_ = f.Close()\n\t\t\treturn fmt.Errorf("刷盘临时文件 %s 失败: %w", tmpPath, err)\n\t\t}\n\t\tif err := f.Close(); err != nil {\n\t\t\treturn fmt.Errorf("关闭临时文件 %s 失败: %w", tmpPath, err)\n\t\t}\n\t\treturn nil\n\t}()\n\n\tif writeErr != nil {\n\t\t_ = os.Remove(tmpPath)\n\t\treturn writeErr\n\t}\n\n\tif err := os.Rename(tmpPath, s.filePath); err != nil {\n\t\t_ = os.Remove(tmpPath)\n\t\treturn fmt.Errorf("替换任务文件 %s 失败: %w", s.filePath, err)\n\t}\n\n\treturn nil\n}\n'
  },
  day5: {
    'go.mod': 'module example.com/taskmgr\n\ngo 1.22\n',
    'main.go':
      'package main\n\nimport (\n\t"fmt"\n\t"log"\n\t"net/http"\n\t"os"\n\n\t"example.com/taskmgr/server"\n\t"example.com/taskmgr/task"\n)\n\nfunc main() {\n\tdataFile := "tasks.json"\n\tif envFile := os.Getenv("TASK_FILE"); envFile != "" {\n\t\tdataFile = envFile\n\t}\n\n\taddr := "127.0.0.1:8080"\n\tif envAddr := os.Getenv("TASK_ADDR"); envAddr != "" {\n\t\taddr = envAddr\n\t}\n\n\tstorage := task.NewFileStorage(dataFile)\n\tmgr, err := task.NewManager(storage)\n\tif err != nil {\n\t\tlog.Fatalf("初始化任务管理器失败: %v", err)\n\t}\n\n\tsrv := server.NewTaskServer(mgr)\n\tfmt.Printf("TaskMgr HTTP 服务已启动，监听地址 http://localhost%s (数据文件: %s)\\n", addr, dataFile)\n\tif err := http.ListenAndServe(addr, srv); err != nil {\n\t\tlog.Fatalf("HTTP 服务异常退出: %v", err)\n\t}\n}\n',
    'task/task.go':
      'package task\n\nimport (\n\t"errors"\n\t"fmt"\n\t"strings"\n)\n\nvar (\n\tErrNotFound     = errors.New("任务不存在")\n\tErrInvalidTitle = errors.New("任务标题不能为空")\n)\n\n// Task 表示单条任务，带有 JSON 序列化标签\ntype Task struct {\n\tID    int    `json:"id"`\n\tTitle string `json:"title"`\n\tDone  bool   `json:"done"`\n}\n\n// Storage 定义任务持久化的最小契约接口\ntype Storage interface {\n\tLoad() ([]Task, error)\n\tSave(tasks []Task) error\n}\n\n// Manager 负责管理任务的增删改查\ntype Manager struct {\n\ttasks   []Task\n\tnextID  int\n\tstorage Storage\n}\n\n// NewManager 创建并初始化任务管理器\nfunc NewManager(storage Storage) (*Manager, error) {\n\tloaded := make([]Task, 0)\n\tif storage != nil {\n\t\tvar err error\n\t\tloaded, err = storage.Load()\n\t\tif err != nil {\n\t\t\treturn nil, fmt.Errorf("初始化加载任务失败: %w", err)\n\t\t}\n\t}\n\n\tnextID := 1\n\tfor _, t := range loaded {\n\t\tif t.ID >= nextID {\n\t\t\tnextID = t.ID + 1\n\t\t}\n\t}\n\n\treturn &Manager{\n\t\ttasks:   loaded,\n\t\tnextID:  nextID,\n\t\tstorage: storage,\n\t}, nil\n}\n\nfunc (m *Manager) save() error {\n\tif m.storage == nil {\n\t\treturn nil\n\t}\n\tif err := m.storage.Save(m.tasks); err != nil {\n\t\treturn fmt.Errorf("保存任务数据失败: %w", err)\n\t}\n\treturn nil\n}\n\nfunc (m *Manager) Add(title string) (Task, error) {\n\tcleanTitle := strings.TrimSpace(title)\n\tif cleanTitle == "" {\n\t\treturn Task{}, ErrInvalidTitle\n\t}\n\n\tnewTask := Task{\n\t\tID:    m.nextID,\n\t\tTitle: cleanTitle,\n\t\tDone:  false,\n\t}\n\tm.tasks = append(m.tasks, newTask)\n\tm.nextID++\n\n\tif err := m.save(); err != nil {\n\t\treturn Task{}, err\n\t}\n\treturn newTask, nil\n}\n\nfunc (m *Manager) List() []Task {\n\tresult := make([]Task, len(m.tasks))\n\tcopy(result, m.tasks)\n\treturn result\n}\n\nfunc (m *Manager) Complete(id int) (Task, error) {\n\tfor i := range m.tasks {\n\t\tif m.tasks[i].ID == id {\n\t\t\tm.tasks[i].Done = true\n\t\t\tif err := m.save(); err != nil {\n\t\t\t\treturn Task{}, err\n\t\t\t}\n\t\t\treturn m.tasks[i], nil\n\t\t}\n\t}\n\treturn Task{}, fmt.Errorf("完成任务 (ID=%d) 失败: %w", id, ErrNotFound)\n}\n\nfunc (m *Manager) Delete(id int) error {\n\tfor i, t := range m.tasks {\n\t\tif t.ID == id {\n\t\t\tm.tasks = append(m.tasks[:i], m.tasks[i+1:]...)\n\t\t\treturn m.save()\n\t\t}\n\t}\n\treturn fmt.Errorf("删除任务 (ID=%d) 失败: %w", id, ErrNotFound)\n}\n',
    'task/file_storage.go':
      'package task\n\nimport (\n\t"bytes"\n\t"encoding/json"\n\t"errors"\n\t"fmt"\n\t"os"\n)\n\n// FileStorage 实现 Storage 接口，将任务列表持久化到 JSON 文件\ntype FileStorage struct {\n\tfilePath string\n}\n\n// NewFileStorage 创建基于指定文件路径的 JSON 存储实例\nfunc NewFileStorage(filePath string) *FileStorage {\n\treturn &FileStorage{filePath: filePath}\n}\n\n// Load 从 JSON 文件加载任务列表\n// - 若文件不存在或为空文件，返回空切片且不报错\n// - 若 JSON 内容损坏，返回明确错误以防止静默覆盖原文件\nfunc (s *FileStorage) Load() ([]Task, error) {\n\tdata, err := os.ReadFile(s.filePath)\n\tif err != nil {\n\t\tif errors.Is(err, os.ErrNotExist) {\n\t\t\treturn []Task{}, nil\n\t\t}\n\t\treturn nil, fmt.Errorf("读取任务文件 %s 失败: %w", s.filePath, err)\n\t}\n\n\tif len(bytes.TrimSpace(data)) == 0 {\n\t\treturn []Task{}, nil\n\t}\n\n\tvar tasks []Task\n\tif err := json.Unmarshal(data, &tasks); err != nil {\n\t\treturn nil, fmt.Errorf("解析任务文件 %s 的 JSON 内容失败(文件可能已损坏): %w", s.filePath, err)\n\t}\n\n\tif tasks == nil {\n\t\treturn []Task{}, nil\n\t}\n\treturn tasks, nil\n}\n\n// Save 将任务列表安全写入 JSON 文件\n// 采用“写临时文件 -> Sync 刷盘 -> 显式检查 Close 错误 -> Rename 原子替换”策略\nfunc (s *FileStorage) Save(tasks []Task) error {\n\tdata, err := json.MarshalIndent(tasks, "", "  ")\n\tif err != nil {\n\t\treturn fmt.Errorf("序列化任务列表为 JSON 失败: %w", err)\n\t}\n\tdata = append(data, \'\\n\')\n\n\ttmpPath := s.filePath + ".tmp"\n\tf, err := os.OpenFile(tmpPath, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0644)\n\tif err != nil {\n\t\treturn fmt.Errorf("创建临时文件 %s 失败: %w", tmpPath, err)\n\t}\n\n\t// 若后续步骤出错，确保关闭文件句柄并清理残留的临时文件\n\twriteErr := func() error {\n\t\tif _, err := f.Write(data); err != nil {\n\t\t\t_ = f.Close()\n\t\t\treturn fmt.Errorf("写入数据到临时文件 %s 失败: %w", tmpPath, err)\n\t\t}\n\t\tif err := f.Sync(); err != nil {\n\t\t\t_ = f.Close()\n\t\t\treturn fmt.Errorf("刷盘临时文件 %s 失败: %w", tmpPath, err)\n\t\t}\n\t\tif err := f.Close(); err != nil {\n\t\t\treturn fmt.Errorf("关闭临时文件 %s 失败: %w", tmpPath, err)\n\t\t}\n\t\treturn nil\n\t}()\n\n\tif writeErr != nil {\n\t\t_ = os.Remove(tmpPath)\n\t\treturn writeErr\n\t}\n\n\tif err := os.Rename(tmpPath, s.filePath); err != nil {\n\t\t_ = os.Remove(tmpPath)\n\t\treturn fmt.Errorf("替换任务文件 %s 失败: %w", s.filePath, err)\n\t}\n\n\treturn nil\n}\n',
    'server/server.go':
      'package server\n\nimport (\n\t"encoding/json"\n\t"errors"\n\t"net/http"\n\t"strconv"\n\n\t"example.com/taskmgr/task"\n)\n\n// TaskServer 封装任务管理的 HTTP 路由与处理器\ntype TaskServer struct {\n\tmanager *task.Manager\n\tmux     *http.ServeMux\n}\n\n// NewTaskServer 创建 TaskServer 并注册所有路由规则\nfunc NewTaskServer(manager *task.Manager) *TaskServer {\n\ts := &TaskServer{\n\t\tmanager: manager,\n\t\tmux:     http.NewServeMux(),\n\t}\n\ts.registerRoutes()\n\treturn s\n}\n\nfunc (s *TaskServer) registerRoutes() {\n\ts.mux.HandleFunc("GET /__go-learning/health", func(w http.ResponseWriter, r *http.Request) {\n\t\tw.Header().Set("X-Delivery-Go-Learning", "taskmgr")\n\t\tw.WriteHeader(http.StatusNoContent)\n\t})\n\ts.mux.HandleFunc("GET /tasks", s.handleListTasks)\n\ts.mux.HandleFunc("POST /tasks", s.handleCreateTask)\n\ts.mux.HandleFunc("PATCH /tasks/{id}/done", s.handleCompleteTask)\n\ts.mux.HandleFunc("DELETE /tasks/{id}", s.handleDeleteTask)\n}\n\n// ServeHTTP 实现 http.Handler 接口，使 TaskServer 可直接传给 http.ListenAndServe 或 httptest\nfunc (s *TaskServer) ServeHTTP(w http.ResponseWriter, r *http.Request) {\n\ts.mux.ServeHTTP(w, r)\n}\n\n// createTaskRequest 定义 POST /tasks 的请求体结构\ntype createTaskRequest struct {\n\tTitle string `json:"title"`\n}\n\n// errorResponse 定义统一的错误响应 JSON 结构\ntype errorResponse struct {\n\tError string `json:"error"`\n}\n\n// messageResponse 定义通用操作成功提示 JSON 结构\ntype messageResponse struct {\n\tMessage string `json:"message"`\n}\n\n// writeJSON 统一设置 JSON 响应头、状态码并输出编码后的 JSON\nfunc writeJSON(w http.ResponseWriter, status int, data any) {\n\tw.Header().Set("Content-Type", "application/json; charset=utf-8")\n\tw.WriteHeader(status)\n\t_ = json.NewEncoder(w).Encode(data)\n}\n\nfunc writeError(w http.ResponseWriter, status int, msg string) {\n\twriteJSON(w, status, errorResponse{Error: msg})\n}\n\n// parseID 校验并解析路径参数中的任务 ID（要求必须为正整数）\nfunc parseID(r *http.Request) (int, error) {\n\trawID := r.PathValue("id")\n\tid, err := strconv.Atoi(rawID)\n\tif err != nil || id <= 0 {\n\t\treturn 0, errors.New("任务 ID 必须是大于 0 的整数")\n\t}\n\treturn id, nil\n}\n\n// handleListTasks 处理 GET /tasks\nfunc (s *TaskServer) handleListTasks(w http.ResponseWriter, r *http.Request) {\n\ttasks := s.manager.List()\n\twriteJSON(w, http.StatusOK, tasks)\n}\n\n// handleCreateTask 处理 POST /tasks\nfunc (s *TaskServer) handleCreateTask(w http.ResponseWriter, r *http.Request) {\n\tdefer r.Body.Close()\n\n\tvar req createTaskRequest\n\tdec := json.NewDecoder(r.Body)\n\tif err := dec.Decode(&req); err != nil {\n\t\twriteError(w, http.StatusBadRequest, "请求体必须是合法的 JSON 格式")\n\t\treturn\n\t}\n\n\tcreated, err := s.manager.Add(req.Title)\n\tif err != nil {\n\t\tif errors.Is(err, task.ErrInvalidTitle) {\n\t\t\twriteError(w, http.StatusBadRequest, err.Error())\n\t\t\treturn\n\t\t}\n\t\twriteError(w, http.StatusInternalServerError, "保存任务失败")\n\t\treturn\n\t}\n\n\twriteJSON(w, http.StatusCreated, created)\n}\n\n// handleCompleteTask 处理 PATCH /tasks/{id}/done\nfunc (s *TaskServer) handleCompleteTask(w http.ResponseWriter, r *http.Request) {\n\tid, err := parseID(r)\n\tif err != nil {\n\t\twriteError(w, http.StatusBadRequest, err.Error())\n\t\treturn\n\t}\n\n\tupdated, err := s.manager.Complete(id)\n\tif err != nil {\n\t\tif errors.Is(err, task.ErrNotFound) {\n\t\t\twriteError(w, http.StatusNotFound, "指定的任务不存在")\n\t\t\treturn\n\t\t}\n\t\twriteError(w, http.StatusInternalServerError, "更新任务状态失败")\n\t\treturn\n\t}\n\n\twriteJSON(w, http.StatusOK, updated)\n}\n\n// handleDeleteTask 处理 DELETE /tasks/{id}\nfunc (s *TaskServer) handleDeleteTask(w http.ResponseWriter, r *http.Request) {\n\tid, err := parseID(r)\n\tif err != nil {\n\t\twriteError(w, http.StatusBadRequest, err.Error())\n\t\treturn\n\t}\n\n\tif err := s.manager.Delete(id); err != nil {\n\t\tif errors.Is(err, task.ErrNotFound) {\n\t\t\twriteError(w, http.StatusNotFound, "指定的任务不存在")\n\t\t\treturn\n\t\t}\n\t\twriteError(w, http.StatusInternalServerError, "删除任务失败")\n\t\treturn\n\t}\n\n\twriteJSON(w, http.StatusOK, messageResponse{Message: "任务已删除"})\n}\n'
  },
  day6: {
    'go.mod': 'module example.com/taskmgr\n\ngo 1.22\n',
    'main.go':
      'package main\n\nimport (\n\t"fmt"\n\t"log"\n\t"net/http"\n\t"os"\n\n\t"example.com/taskmgr/server"\n\t"example.com/taskmgr/task"\n)\n\nfunc main() {\n\tdataFile := "tasks.json"\n\tif envFile := os.Getenv("TASK_FILE"); envFile != "" {\n\t\tdataFile = envFile\n\t}\n\n\taddr := "127.0.0.1:8080"\n\tif envAddr := os.Getenv("TASK_ADDR"); envAddr != "" {\n\t\taddr = envAddr\n\t}\n\n\tstorage := task.NewFileStorage(dataFile)\n\tmgr, err := task.NewManager(storage)\n\tif err != nil {\n\t\tlog.Fatalf("初始化任务管理器失败: %v", err)\n\t}\n\n\tsrv := server.NewTaskServer(mgr)\n\tfmt.Printf("TaskMgr HTTP 服务已启动，监听地址 http://localhost%s (数据文件: %s)\\n", addr, dataFile)\n\tif err := http.ListenAndServe(addr, srv); err != nil {\n\t\tlog.Fatalf("HTTP 服务异常退出: %v", err)\n\t}\n}\n',
    'task/task.go':
      'package task\n\nimport (\n\t"errors"\n\t"fmt"\n\t"strings"\n\t"sync"\n)\n\nvar (\n\tErrNotFound     = errors.New("任务不存在")\n\tErrInvalidTitle = errors.New("任务标题不能为空")\n)\n\n// Task 表示单条任务，带有 JSON 序列化标签\ntype Task struct {\n\tID    int    `json:"id"`\n\tTitle string `json:"title"`\n\tDone  bool   `json:"done"`\n}\n\n// Storage 定义任务持久化的最小契约接口\ntype Storage interface {\n\tLoad() ([]Task, error)\n\tSave(tasks []Task) error\n}\n\n// Manager 负责管理任务的增删改查，内置互斥锁保证并发安全\ntype Manager struct {\n\tmu      sync.Mutex\n\ttasks   []Task\n\tnextID  int\n\tstorage Storage\n}\n\n// NewManager 创建并初始化任务管理器\nfunc NewManager(storage Storage) (*Manager, error) {\n\tloaded := make([]Task, 0)\n\tif storage != nil {\n\t\tvar err error\n\t\tloaded, err = storage.Load()\n\t\tif err != nil {\n\t\t\treturn nil, fmt.Errorf("初始化加载任务失败: %w", err)\n\t\t}\n\t}\n\n\tnextID := 1\n\tfor _, t := range loaded {\n\t\tif t.ID >= nextID {\n\t\t\tnextID = t.ID + 1\n\t\t}\n\t}\n\n\treturn &Manager{\n\t\ttasks:   loaded,\n\t\tnextID:  nextID,\n\t\tstorage: storage,\n\t}, nil\n}\n\n// saveTasks 将指定的任务切片持久化到存储层（调用方需已持有 m.mu 锁）\nfunc (m *Manager) saveTasks(tasks []Task) error {\n\tif m.storage == nil {\n\t\treturn nil\n\t}\n\tif err := m.storage.Save(tasks); err != nil {\n\t\treturn fmt.Errorf("保存任务数据失败: %w", err)\n\t}\n\treturn nil\n}\n\n// Add 校验标题并新增一条任务（并发安全，且在保存失败时保持原内存状态不变）\nfunc (m *Manager) Add(title string) (Task, error) {\n\tcleanTitle := strings.TrimSpace(title)\n\tif cleanTitle == "" {\n\t\treturn Task{}, ErrInvalidTitle\n\t}\n\n\tm.mu.Lock()\n\tdefer m.mu.Unlock()\n\n\tnewTask := Task{\n\t\tID:    m.nextID,\n\t\tTitle: cleanTitle,\n\t\tDone:  false,\n\t}\n\n\tupdated := make([]Task, len(m.tasks), len(m.tasks)+1)\n\tcopy(updated, m.tasks)\n\tupdated = append(updated, newTask)\n\n\tif err := m.saveTasks(updated); err != nil {\n\t\treturn Task{}, err\n\t}\n\n\tm.tasks = updated\n\tm.nextID++\n\treturn newTask, nil\n}\n\n// List 返回当前所有任务的副本切片（并发安全，防止外部读写底层数组引发竞争）\nfunc (m *Manager) List() []Task {\n\tm.mu.Lock()\n\tdefer m.mu.Unlock()\n\n\tresult := make([]Task, len(m.tasks))\n\tcopy(result, m.tasks)\n\treturn result\n}\n\n// Complete 根据 ID 将任务标记为已完成（并发安全，保存失败时回滚状态）\nfunc (m *Manager) Complete(id int) (Task, error) {\n\tm.mu.Lock()\n\tdefer m.mu.Unlock()\n\n\tfor i := range m.tasks {\n\t\tif m.tasks[i].ID == id {\n\t\t\tprevDone := m.tasks[i].Done\n\t\t\tm.tasks[i].Done = true\n\t\t\tif err := m.saveTasks(m.tasks); err != nil {\n\t\t\t\tm.tasks[i].Done = prevDone\n\t\t\t\treturn Task{}, err\n\t\t\t}\n\t\t\treturn m.tasks[i], nil\n\t\t}\n\t}\n\treturn Task{}, fmt.Errorf("完成任务 (ID=%d) 失败: %w", id, ErrNotFound)\n}\n\n// Delete 根据 ID 删除任务（并发安全，保存失败时不修改原切片）\nfunc (m *Manager) Delete(id int) error {\n\tm.mu.Lock()\n\tdefer m.mu.Unlock()\n\n\tfor i, t := range m.tasks {\n\t\tif t.ID == id {\n\t\t\tupdated := make([]Task, 0, len(m.tasks)-1)\n\t\t\tupdated = append(updated, m.tasks[:i]...)\n\t\t\tupdated = append(updated, m.tasks[i+1:]...)\n\n\t\t\tif err := m.saveTasks(updated); err != nil {\n\t\t\t\treturn err\n\t\t\t}\n\t\t\tm.tasks = updated\n\t\t\treturn nil\n\t\t}\n\t}\n\treturn fmt.Errorf("删除任务 (ID=%d) 失败: %w", id, ErrNotFound)\n}\n',
    'task/file_storage.go':
      'package task\n\nimport (\n\t"bytes"\n\t"encoding/json"\n\t"errors"\n\t"fmt"\n\t"os"\n)\n\n// FileStorage 实现 Storage 接口，将任务列表持久化到 JSON 文件\ntype FileStorage struct {\n\tfilePath string\n}\n\n// NewFileStorage 创建基于指定文件路径的 JSON 存储实例\nfunc NewFileStorage(filePath string) *FileStorage {\n\treturn &FileStorage{filePath: filePath}\n}\n\n// Load 从 JSON 文件加载任务列表\n// - 若文件不存在或为空文件，返回空切片且不报错\n// - 若 JSON 内容损坏，返回明确错误以防止静默覆盖原文件\nfunc (s *FileStorage) Load() ([]Task, error) {\n\tdata, err := os.ReadFile(s.filePath)\n\tif err != nil {\n\t\tif errors.Is(err, os.ErrNotExist) {\n\t\t\treturn []Task{}, nil\n\t\t}\n\t\treturn nil, fmt.Errorf("读取任务文件 %s 失败: %w", s.filePath, err)\n\t}\n\n\tif len(bytes.TrimSpace(data)) == 0 {\n\t\treturn []Task{}, nil\n\t}\n\n\tvar tasks []Task\n\tif err := json.Unmarshal(data, &tasks); err != nil {\n\t\treturn nil, fmt.Errorf("解析任务文件 %s 的 JSON 内容失败(文件可能已损坏): %w", s.filePath, err)\n\t}\n\n\tif tasks == nil {\n\t\treturn []Task{}, nil\n\t}\n\treturn tasks, nil\n}\n\n// Save 将任务列表安全写入 JSON 文件\n// 采用“写临时文件 -> Sync 刷盘 -> 显式检查 Close 错误 -> Rename 原子替换”策略\nfunc (s *FileStorage) Save(tasks []Task) error {\n\tdata, err := json.MarshalIndent(tasks, "", "  ")\n\tif err != nil {\n\t\treturn fmt.Errorf("序列化任务列表为 JSON 失败: %w", err)\n\t}\n\tdata = append(data, \'\\n\')\n\n\ttmpPath := s.filePath + ".tmp"\n\tf, err := os.OpenFile(tmpPath, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0644)\n\tif err != nil {\n\t\treturn fmt.Errorf("创建临时文件 %s 失败: %w", tmpPath, err)\n\t}\n\n\t// 若后续步骤出错，确保关闭文件句柄并清理残留的临时文件\n\twriteErr := func() error {\n\t\tif _, err := f.Write(data); err != nil {\n\t\t\t_ = f.Close()\n\t\t\treturn fmt.Errorf("写入数据到临时文件 %s 失败: %w", tmpPath, err)\n\t\t}\n\t\tif err := f.Sync(); err != nil {\n\t\t\t_ = f.Close()\n\t\t\treturn fmt.Errorf("刷盘临时文件 %s 失败: %w", tmpPath, err)\n\t\t}\n\t\tif err := f.Close(); err != nil {\n\t\t\treturn fmt.Errorf("关闭临时文件 %s 失败: %w", tmpPath, err)\n\t\t}\n\t\treturn nil\n\t}()\n\n\tif writeErr != nil {\n\t\t_ = os.Remove(tmpPath)\n\t\treturn writeErr\n\t}\n\n\tif err := os.Rename(tmpPath, s.filePath); err != nil {\n\t\t_ = os.Remove(tmpPath)\n\t\treturn fmt.Errorf("替换任务文件 %s 失败: %w", s.filePath, err)\n\t}\n\n\treturn nil\n}\n',
    'task/task_test.go':
      'package task\n\nimport (\n\t"errors"\n\t"os"\n\t"path/filepath"\n\t"sync"\n\t"testing"\n)\n\n// TestManagerCRUDAndValidation 验证任务的增、查、完成、删除及错误分支\nfunc TestManagerCRUDAndValidation(t *testing.T) {\n\tmgr, err := NewManager(nil)\n\tif err != nil {\n\t\tt.Fatalf("NewManager 失败: %v", err)\n\t}\n\n\t// 1. 验证空白标题返回 ErrInvalidTitle\n\tif _, err := mgr.Add("   "); !errors.Is(err, ErrInvalidTitle) {\n\t\tt.Fatalf("期望返回 ErrInvalidTitle，实际得到: %v", err)\n\t}\n\n\t// 2. 验证正常新增\n\tt1, err := mgr.Add("第一条任务")\n\tif err != nil {\n\t\tt.Fatalf("Add 失败: %v", err)\n\t}\n\tif t1.ID != 1 || t1.Title != "第一条任务" || t1.Done {\n\t\tt.Fatalf("新增任务字段不符合预期: %+v", t1)\n\t}\n\n\t// 3. 验证标记完成\n\tcompleted, err := mgr.Complete(t1.ID)\n\tif err != nil || !completed.Done {\n\t\tt.Fatalf("Complete 失败: task=%+v, err=%v", completed, err)\n\t}\n\n\t// 4. 验证操作不存在的任务返回 ErrNotFound\n\tif _, err := mgr.Complete(999); !errors.Is(err, ErrNotFound) {\n\t\tt.Fatalf("期望 Complete(999) 返回 ErrNotFound，实际得到: %v", err)\n\t}\n\tif err := mgr.Delete(999); !errors.Is(err, ErrNotFound) {\n\t\tt.Fatalf("期望 Delete(999) 返回 ErrNotFound，实际得到: %v", err)\n\t}\n\n\t// 5. 验证删除任务\n\tif err := mgr.Delete(t1.ID); err != nil {\n\t\tt.Fatalf("Delete 失败: %v", err)\n\t}\n\tif got := len(mgr.List()); got != 0 {\n\t\tt.Fatalf("删除后期望任务数为 0，实际为 %d", got)\n\t}\n}\n\n// TestFileStoragePersistenceAndCorruption 验证文件持久化恢复与损坏检测\nfunc TestFileStoragePersistenceAndCorruption(t *testing.T) {\n\ttmpDir := t.TempDir()\n\tfilePath := filepath.Join(tmpDir, "tasks.json")\n\tstore := NewFileStorage(filePath)\n\n\t// 1. 首次启动（文件不存在）应成功且列表为空\n\tmgr1, err := NewManager(store)\n\tif err != nil {\n\t\tt.Fatalf("首次初始化失败: %v", err)\n\t}\n\tt1, _ := mgr1.Add("持久化任务 A")\n\tt2, _ := mgr1.Add("持久化任务 B")\n\t_, _ = mgr1.Complete(t1.ID)\n\n\t// 2. 模拟服务重启：用同一个文件重新创建 Manager\n\tmgr2, err := NewManager(store)\n\tif err != nil {\n\t\tt.Fatalf("重启加载失败: %v", err)\n\t}\n\tlist := mgr2.List()\n\tif len(list) != 2 || !list[0].Done || list[1].ID != t2.ID {\n\t\tt.Fatalf("重启后恢复的数据不匹配: %+v", list)\n\t}\n\n\t// 3. 重启后再新增任务，ID 应从 3 继续递增\n\tt3, err := mgr2.Add("重启后新任务 C")\n\tif err != nil || t3.ID != 3 {\n\t\tt.Fatalf("期望新任务 ID 为 3，实际得到: %+v, err=%v", t3, err)\n\t}\n\n\t// 4. 模拟文件内容损坏，验证能够识别并报错\n\tif err := os.WriteFile(filePath, []byte("{corrupted json"), 0644); err != nil {\n\t\tt.Fatalf("写入损坏文件失败: %v", err)\n\t}\n\tif _, err := NewManager(store); err == nil {\n\t\tt.Fatal("期望加载损坏的 JSON 文件时返回错误，但返回了 nil")\n\t}\n}\n\n// TestManagerConcurrentAccess 验证多 goroutine 并发读写下的安全性（配合 go test -race）\nfunc TestManagerConcurrentAccess(t *testing.T) {\n\ttmpDir := t.TempDir()\n\tstore := NewFileStorage(filepath.Join(tmpDir, "concurrent_tasks.json"))\n\tmgr, err := NewManager(store)\n\tif err != nil {\n\t\tt.Fatalf("初始化失败: %v", err)\n\t}\n\n\tconst workers = 20\n\tvar wg sync.WaitGroup\n\twg.Add(workers)\n\n\tfor i := 0; i < workers; i++ {\n\t\tgo func() {\n\t\t\tdefer wg.Done()\n\t\t\tcreated, err := mgr.Add("并发任务")\n\t\t\tif err != nil {\n\t\t\t\tt.Errorf("并发 Add 失败: %v", err)\n\t\t\t\treturn\n\t\t\t}\n\t\t\t_ = mgr.List()\n\t\t\tif _, err := mgr.Complete(created.ID); err != nil {\n\t\t\t\tt.Errorf("并发 Complete 失败: %v", err)\n\t\t\t}\n\t\t}()\n\t}\n\n\twg.Wait()\n\n\ttasks := mgr.List()\n\tif len(tasks) != workers {\n\t\tt.Fatalf("期望最终任务数量为 %d，实际为 %d", workers, len(tasks))\n\t}\n}\n',
    'server/server.go':
      'package server\n\nimport (\n\t"encoding/json"\n\t"errors"\n\t"net/http"\n\t"strconv"\n\n\t"example.com/taskmgr/task"\n)\n\n// TaskServer 封装任务管理的 HTTP 路由与处理器\ntype TaskServer struct {\n\tmanager *task.Manager\n\tmux     *http.ServeMux\n}\n\n// NewTaskServer 创建 TaskServer 并注册所有路由规则\nfunc NewTaskServer(manager *task.Manager) *TaskServer {\n\ts := &TaskServer{\n\t\tmanager: manager,\n\t\tmux:     http.NewServeMux(),\n\t}\n\ts.registerRoutes()\n\treturn s\n}\n\nfunc (s *TaskServer) registerRoutes() {\n\ts.mux.HandleFunc("GET /__go-learning/health", func(w http.ResponseWriter, r *http.Request) {\n\t\tw.Header().Set("X-Delivery-Go-Learning", "taskmgr")\n\t\tw.WriteHeader(http.StatusNoContent)\n\t})\n\ts.mux.HandleFunc("GET /tasks", s.handleListTasks)\n\ts.mux.HandleFunc("POST /tasks", s.handleCreateTask)\n\ts.mux.HandleFunc("PATCH /tasks/{id}/done", s.handleCompleteTask)\n\ts.mux.HandleFunc("DELETE /tasks/{id}", s.handleDeleteTask)\n}\n\n// ServeHTTP 实现 http.Handler 接口，使 TaskServer 可直接传给 http.ListenAndServe 或 httptest\nfunc (s *TaskServer) ServeHTTP(w http.ResponseWriter, r *http.Request) {\n\ts.mux.ServeHTTP(w, r)\n}\n\n// createTaskRequest 定义 POST /tasks 的请求体结构\ntype createTaskRequest struct {\n\tTitle string `json:"title"`\n}\n\n// errorResponse 定义统一的错误响应 JSON 结构\ntype errorResponse struct {\n\tError string `json:"error"`\n}\n\n// messageResponse 定义通用操作成功提示 JSON 结构\ntype messageResponse struct {\n\tMessage string `json:"message"`\n}\n\n// writeJSON 统一设置 JSON 响应头、状态码并输出编码后的 JSON\nfunc writeJSON(w http.ResponseWriter, status int, data any) {\n\tw.Header().Set("Content-Type", "application/json; charset=utf-8")\n\tw.WriteHeader(status)\n\t_ = json.NewEncoder(w).Encode(data)\n}\n\nfunc writeError(w http.ResponseWriter, status int, msg string) {\n\twriteJSON(w, status, errorResponse{Error: msg})\n}\n\n// parseID 校验并解析路径参数中的任务 ID（要求必须为正整数）\nfunc parseID(r *http.Request) (int, error) {\n\trawID := r.PathValue("id")\n\tid, err := strconv.Atoi(rawID)\n\tif err != nil || id <= 0 {\n\t\treturn 0, errors.New("任务 ID 必须是大于 0 的整数")\n\t}\n\treturn id, nil\n}\n\n// handleListTasks 处理 GET /tasks\nfunc (s *TaskServer) handleListTasks(w http.ResponseWriter, r *http.Request) {\n\ttasks := s.manager.List()\n\twriteJSON(w, http.StatusOK, tasks)\n}\n\n// handleCreateTask 处理 POST /tasks\nfunc (s *TaskServer) handleCreateTask(w http.ResponseWriter, r *http.Request) {\n\tdefer r.Body.Close()\n\n\tvar req createTaskRequest\n\tdec := json.NewDecoder(r.Body)\n\tif err := dec.Decode(&req); err != nil {\n\t\twriteError(w, http.StatusBadRequest, "请求体必须是合法的 JSON 格式")\n\t\treturn\n\t}\n\n\tcreated, err := s.manager.Add(req.Title)\n\tif err != nil {\n\t\tif errors.Is(err, task.ErrInvalidTitle) {\n\t\t\twriteError(w, http.StatusBadRequest, err.Error())\n\t\t\treturn\n\t\t}\n\t\twriteError(w, http.StatusInternalServerError, "保存任务失败")\n\t\treturn\n\t}\n\n\twriteJSON(w, http.StatusCreated, created)\n}\n\n// handleCompleteTask 处理 PATCH /tasks/{id}/done\nfunc (s *TaskServer) handleCompleteTask(w http.ResponseWriter, r *http.Request) {\n\tid, err := parseID(r)\n\tif err != nil {\n\t\twriteError(w, http.StatusBadRequest, err.Error())\n\t\treturn\n\t}\n\n\tupdated, err := s.manager.Complete(id)\n\tif err != nil {\n\t\tif errors.Is(err, task.ErrNotFound) {\n\t\t\twriteError(w, http.StatusNotFound, "指定的任务不存在")\n\t\t\treturn\n\t\t}\n\t\twriteError(w, http.StatusInternalServerError, "更新任务状态失败")\n\t\treturn\n\t}\n\n\twriteJSON(w, http.StatusOK, updated)\n}\n\n// handleDeleteTask 处理 DELETE /tasks/{id}\nfunc (s *TaskServer) handleDeleteTask(w http.ResponseWriter, r *http.Request) {\n\tid, err := parseID(r)\n\tif err != nil {\n\t\twriteError(w, http.StatusBadRequest, err.Error())\n\t\treturn\n\t}\n\n\tif err := s.manager.Delete(id); err != nil {\n\t\tif errors.Is(err, task.ErrNotFound) {\n\t\t\twriteError(w, http.StatusNotFound, "指定的任务不存在")\n\t\t\treturn\n\t\t}\n\t\twriteError(w, http.StatusInternalServerError, "删除任务失败")\n\t\treturn\n\t}\n\n\twriteJSON(w, http.StatusOK, messageResponse{Message: "任务已删除"})\n}\n',
    'server/server_test.go':
      'package server\n\nimport (\n\t"bytes"\n\t"encoding/json"\n\t"fmt"\n\t"net/http"\n\t"net/http/httptest"\n\t"path/filepath"\n\t"sync"\n\t"testing"\n\n\t"example.com/taskmgr/task"\n)\n\nfunc setupTestServer(t *testing.T) *TaskServer {\n\tt.Helper()\n\tstore := task.NewFileStorage(filepath.Join(t.TempDir(), "test_tasks.json"))\n\tmgr, err := task.NewManager(store)\n\tif err != nil {\n\t\tt.Fatalf("创建 Manager 失败: %v", err)\n\t}\n\treturn NewTaskServer(mgr)\n}\n\n// TestTaskServerEndToEnd 验证 HTTP 增删改查及异常输入状态码\nfunc TestTaskServerEndToEnd(t *testing.T) {\n\tsrv := setupTestServer(t)\n\n\t// 1. POST /tasks 创建任务 -> 期望 201 Created\n\treqBody := bytes.NewBufferString(`{"title":"编写 HTTP 测试"}`)\n\treq := httptest.NewRequest(http.MethodPost, "/tasks", reqBody)\n\trec := httptest.NewRecorder()\n\tsrv.ServeHTTP(rec, req)\n\n\tif rec.Code != http.StatusCreated {\n\t\tt.Fatalf("期望状态码 201，实际得到 %d, 响应: %s", rec.Code, rec.Body.String())\n\t}\n\n\tvar created task.Task\n\tif err := json.Unmarshal(rec.Body.Bytes(), &created); err != nil {\n\t\tt.Fatalf("解析创建响应失败: %v", err)\n\t}\n\tif created.ID != 1 || created.Title != "编写 HTTP 测试" || created.Done {\n\t\tt.Fatalf("创建的任务内容不符: %+v", created)\n\t}\n\n\t// 2. POST /tasks 传入空标题 -> 期望 400 Bad Request\n\tbadReq := httptest.NewRequest(http.MethodPost, "/tasks", bytes.NewBufferString(`{"title":"  "}`))\n\tbadRec := httptest.NewRecorder()\n\tsrv.ServeHTTP(badRec, badReq)\n\tif badRec.Code != http.StatusBadRequest {\n\t\tt.Fatalf("空标题期望状态码 400，实际得到 %d", badRec.Code)\n\t}\n\n\t// 3. PATCH /tasks/1/done 标记完成 -> 期望 200 OK\n\tpatchReq := httptest.NewRequest(http.MethodPatch, "/tasks/1/done", nil)\n\tpatchRec := httptest.NewRecorder()\n\tsrv.ServeHTTP(patchRec, patchReq)\n\tif patchRec.Code != http.StatusOK {\n\t\tt.Fatalf("完成任务期望状态码 200，实际得到 %d", patchRec.Code)\n\t}\n\n\t// 4. PATCH /tasks/999/done 不存在的任务 -> 期望 404 Not Found\n\tnotFoundReq := httptest.NewRequest(http.MethodPatch, "/tasks/999/done", nil)\n\tnotFoundRec := httptest.NewRecorder()\n\tsrv.ServeHTTP(notFoundRec, notFoundReq)\n\tif notFoundRec.Code != http.StatusNotFound {\n\t\tt.Fatalf("不存在的任务期望状态码 404，实际得到 %d", notFoundRec.Code)\n\t}\n\n\t// 5. DELETE /tasks/1 删除任务 -> 期望 200 OK\n\tdelReq := httptest.NewRequest(http.MethodDelete, "/tasks/1", nil)\n\tdelRec := httptest.NewRecorder()\n\tsrv.ServeHTTP(delRec, delReq)\n\tif delRec.Code != http.StatusOK {\n\t\tt.Fatalf("删除任务期望状态码 200，实际得到 %d", delRec.Code)\n\t}\n\n\t// 6. GET /tasks 确认列表已清空 -> 期望 200 OK 且长度为 0\n\tlistReq := httptest.NewRequest(http.MethodGet, "/tasks", nil)\n\tlistRec := httptest.NewRecorder()\n\tsrv.ServeHTTP(listRec, listReq)\n\tvar list []task.Task\n\t_ = json.Unmarshal(listRec.Body.Bytes(), &list)\n\tif len(list) != 0 {\n\t\tt.Fatalf("删除后期望列表为空，实际得到: %+v", list)\n\t}\n}\n\n// TestTaskServerConcurrentRequests 验证并发 HTTP 请求不会触发数据竞争\nfunc TestTaskServerConcurrentRequests(t *testing.T) {\n\tsrv := setupTestServer(t)\n\n\tconst total = 15\n\tvar wg sync.WaitGroup\n\twg.Add(total)\n\n\tfor i := 0; i < total; i++ {\n\t\tgo func(idx int) {\n\t\t\tdefer wg.Done()\n\t\t\tpayload := fmt.Sprintf(`{"title":"并发HTTP任务-%d"}`, idx)\n\t\t\tpostReq := httptest.NewRequest(http.MethodPost, "/tasks", bytes.NewBufferString(payload))\n\t\t\tpostRec := httptest.NewRecorder()\n\t\t\tsrv.ServeHTTP(postRec, postReq)\n\t\t\tif postRec.Code != http.StatusCreated {\n\t\t\t\tt.Errorf("并发 POST 状态码异常: %d", postRec.Code)\n\t\t\t}\n\n\t\t\tgetReq := httptest.NewRequest(http.MethodGet, "/tasks", nil)\n\t\t\tgetRec := httptest.NewRecorder()\n\t\t\tsrv.ServeHTTP(getRec, getReq)\n\t\t\tif getRec.Code != http.StatusOK {\n\t\t\t\tt.Errorf("并发 GET 状态码异常: %d", getRec.Code)\n\t\t\t}\n\t\t}(i)\n\t}\n\n\twg.Wait()\n}\n'
  },
  day7: {
    'go.mod': 'module example.com/taskmgr\n\ngo 1.22\n',
    'main.go':
      'package main\n\nimport (\n\t"fmt"\n\t"log"\n\t"net/http"\n\t"os"\n\n\t"example.com/taskmgr/server"\n\t"example.com/taskmgr/task"\n)\n\nfunc main() {\n\tdataFile := "tasks.json"\n\tif envFile := os.Getenv("TASK_FILE"); envFile != "" {\n\t\tdataFile = envFile\n\t}\n\n\taddr := "127.0.0.1:8080"\n\tif envAddr := os.Getenv("TASK_ADDR"); envAddr != "" {\n\t\taddr = envAddr\n\t}\n\n\tstorage := task.NewFileStorage(dataFile)\n\tmgr, err := task.NewManager(storage)\n\tif err != nil {\n\t\tlog.Fatalf("初始化任务管理器失败: %v", err)\n\t}\n\n\tsrv := server.NewTaskServer(mgr)\n\tfmt.Printf("TaskMgr HTTP 服务已启动，监听地址 http://localhost%s (数据文件: %s)\\n", addr, dataFile)\n\tif err := http.ListenAndServe(addr, srv); err != nil {\n\t\tlog.Fatalf("HTTP 服务异常退出: %v", err)\n\t}\n}\n',
    'task/task.go':
      'package task\n\nimport (\n\t"errors"\n\t"fmt"\n\t"strings"\n\t"sync"\n)\n\nvar (\n\tErrNotFound     = errors.New("任务不存在")\n\tErrInvalidTitle = errors.New("任务标题不能为空")\n)\n\n// Task 表示单条任务，带有 JSON 序列化标签\ntype Task struct {\n\tID    int    `json:"id"`\n\tTitle string `json:"title"`\n\tDone  bool   `json:"done"`\n}\n\n// Storage 定义任务持久化的最小契约接口\ntype Storage interface {\n\tLoad() ([]Task, error)\n\tSave(tasks []Task) error\n}\n\n// Manager 负责管理任务的增删改查，内置互斥锁保证并发安全\ntype Manager struct {\n\tmu      sync.Mutex\n\ttasks   []Task\n\tnextID  int\n\tstorage Storage\n}\n\n// NewManager 创建并初始化任务管理器\nfunc NewManager(storage Storage) (*Manager, error) {\n\tloaded := make([]Task, 0)\n\tif storage != nil {\n\t\tvar err error\n\t\tloaded, err = storage.Load()\n\t\tif err != nil {\n\t\t\treturn nil, fmt.Errorf("初始化加载任务失败: %w", err)\n\t\t}\n\t}\n\n\tnextID := 1\n\tfor _, t := range loaded {\n\t\tif t.ID >= nextID {\n\t\t\tnextID = t.ID + 1\n\t\t}\n\t}\n\n\treturn &Manager{\n\t\ttasks:   loaded,\n\t\tnextID:  nextID,\n\t\tstorage: storage,\n\t}, nil\n}\n\n// saveTasks 将指定的任务切片持久化到存储层（调用方需已持有 m.mu 锁）\nfunc (m *Manager) saveTasks(tasks []Task) error {\n\tif m.storage == nil {\n\t\treturn nil\n\t}\n\tif err := m.storage.Save(tasks); err != nil {\n\t\treturn fmt.Errorf("保存任务数据失败: %w", err)\n\t}\n\treturn nil\n}\n\n// Add 校验标题并新增一条任务（并发安全，且在保存失败时保持原内存状态不变）\nfunc (m *Manager) Add(title string) (Task, error) {\n\tcleanTitle := strings.TrimSpace(title)\n\tif cleanTitle == "" {\n\t\treturn Task{}, ErrInvalidTitle\n\t}\n\n\tm.mu.Lock()\n\tdefer m.mu.Unlock()\n\n\tnewTask := Task{\n\t\tID:    m.nextID,\n\t\tTitle: cleanTitle,\n\t\tDone:  false,\n\t}\n\n\tupdated := make([]Task, len(m.tasks), len(m.tasks)+1)\n\tcopy(updated, m.tasks)\n\tupdated = append(updated, newTask)\n\n\tif err := m.saveTasks(updated); err != nil {\n\t\treturn Task{}, err\n\t}\n\n\tm.tasks = updated\n\tm.nextID++\n\treturn newTask, nil\n}\n\n// List 返回当前所有任务的副本切片（并发安全，防止外部读写底层数组引发竞争）\nfunc (m *Manager) List() []Task {\n\tm.mu.Lock()\n\tdefer m.mu.Unlock()\n\n\tresult := make([]Task, len(m.tasks))\n\tcopy(result, m.tasks)\n\treturn result\n}\n\n// Complete 根据 ID 将任务标记为已完成（并发安全，保存失败时回滚状态）\nfunc (m *Manager) Complete(id int) (Task, error) {\n\tm.mu.Lock()\n\tdefer m.mu.Unlock()\n\n\tfor i := range m.tasks {\n\t\tif m.tasks[i].ID == id {\n\t\t\tprevDone := m.tasks[i].Done\n\t\t\tm.tasks[i].Done = true\n\t\t\tif err := m.saveTasks(m.tasks); err != nil {\n\t\t\t\tm.tasks[i].Done = prevDone\n\t\t\t\treturn Task{}, err\n\t\t\t}\n\t\t\treturn m.tasks[i], nil\n\t\t}\n\t}\n\treturn Task{}, fmt.Errorf("完成任务 (ID=%d) 失败: %w", id, ErrNotFound)\n}\n\n// Delete 根据 ID 删除任务（并发安全，保存失败时不修改原切片）\nfunc (m *Manager) Delete(id int) error {\n\tm.mu.Lock()\n\tdefer m.mu.Unlock()\n\n\tfor i, t := range m.tasks {\n\t\tif t.ID == id {\n\t\t\tupdated := make([]Task, 0, len(m.tasks)-1)\n\t\t\tupdated = append(updated, m.tasks[:i]...)\n\t\t\tupdated = append(updated, m.tasks[i+1:]...)\n\n\t\t\tif err := m.saveTasks(updated); err != nil {\n\t\t\t\treturn err\n\t\t\t}\n\t\t\tm.tasks = updated\n\t\t\treturn nil\n\t\t}\n\t}\n\treturn fmt.Errorf("删除任务 (ID=%d) 失败: %w", id, ErrNotFound)\n}\n',
    'task/file_storage.go':
      'package task\n\nimport (\n\t"bytes"\n\t"encoding/json"\n\t"errors"\n\t"fmt"\n\t"os"\n)\n\n// FileStorage 实现 Storage 接口，将任务列表持久化到 JSON 文件\ntype FileStorage struct {\n\tfilePath string\n}\n\n// NewFileStorage 创建基于指定文件路径的 JSON 存储实例\nfunc NewFileStorage(filePath string) *FileStorage {\n\treturn &FileStorage{filePath: filePath}\n}\n\n// Load 从 JSON 文件加载任务列表\n// - 若文件不存在或为空文件，返回空切片且不报错\n// - 若 JSON 内容损坏，返回明确错误以防止静默覆盖原文件\nfunc (s *FileStorage) Load() ([]Task, error) {\n\tdata, err := os.ReadFile(s.filePath)\n\tif err != nil {\n\t\tif errors.Is(err, os.ErrNotExist) {\n\t\t\treturn []Task{}, nil\n\t\t}\n\t\treturn nil, fmt.Errorf("读取任务文件 %s 失败: %w", s.filePath, err)\n\t}\n\n\tif len(bytes.TrimSpace(data)) == 0 {\n\t\treturn []Task{}, nil\n\t}\n\n\tvar tasks []Task\n\tif err := json.Unmarshal(data, &tasks); err != nil {\n\t\treturn nil, fmt.Errorf("解析任务文件 %s 的 JSON 内容失败(文件可能已损坏): %w", s.filePath, err)\n\t}\n\n\tif tasks == nil {\n\t\treturn []Task{}, nil\n\t}\n\treturn tasks, nil\n}\n\n// Save 将任务列表安全写入 JSON 文件\n// 采用“写临时文件 -> Sync 刷盘 -> 显式检查 Close 错误 -> Rename 原子替换”策略\nfunc (s *FileStorage) Save(tasks []Task) error {\n\tdata, err := json.MarshalIndent(tasks, "", "  ")\n\tif err != nil {\n\t\treturn fmt.Errorf("序列化任务列表为 JSON 失败: %w", err)\n\t}\n\tdata = append(data, \'\\n\')\n\n\ttmpPath := s.filePath + ".tmp"\n\tf, err := os.OpenFile(tmpPath, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0644)\n\tif err != nil {\n\t\treturn fmt.Errorf("创建临时文件 %s 失败: %w", tmpPath, err)\n\t}\n\n\t// 若后续步骤出错，确保关闭文件句柄并清理残留的临时文件\n\twriteErr := func() error {\n\t\tif _, err := f.Write(data); err != nil {\n\t\t\t_ = f.Close()\n\t\t\treturn fmt.Errorf("写入数据到临时文件 %s 失败: %w", tmpPath, err)\n\t\t}\n\t\tif err := f.Sync(); err != nil {\n\t\t\t_ = f.Close()\n\t\t\treturn fmt.Errorf("刷盘临时文件 %s 失败: %w", tmpPath, err)\n\t\t}\n\t\tif err := f.Close(); err != nil {\n\t\t\treturn fmt.Errorf("关闭临时文件 %s 失败: %w", tmpPath, err)\n\t\t}\n\t\treturn nil\n\t}()\n\n\tif writeErr != nil {\n\t\t_ = os.Remove(tmpPath)\n\t\treturn writeErr\n\t}\n\n\tif err := os.Rename(tmpPath, s.filePath); err != nil {\n\t\t_ = os.Remove(tmpPath)\n\t\treturn fmt.Errorf("替换任务文件 %s 失败: %w", s.filePath, err)\n\t}\n\n\treturn nil\n}\n',
    'task/task_test.go':
      'package task\n\nimport (\n\t"errors"\n\t"os"\n\t"path/filepath"\n\t"sync"\n\t"testing"\n)\n\n// TestManagerCRUDAndValidation 验证任务的增、查、完成、删除及错误分支\nfunc TestManagerCRUDAndValidation(t *testing.T) {\n\tmgr, err := NewManager(nil)\n\tif err != nil {\n\t\tt.Fatalf("NewManager 失败: %v", err)\n\t}\n\n\t// 1. 验证空白标题返回 ErrInvalidTitle\n\tif _, err := mgr.Add("   "); !errors.Is(err, ErrInvalidTitle) {\n\t\tt.Fatalf("期望返回 ErrInvalidTitle，实际得到: %v", err)\n\t}\n\n\t// 2. 验证正常新增\n\tt1, err := mgr.Add("第一条任务")\n\tif err != nil {\n\t\tt.Fatalf("Add 失败: %v", err)\n\t}\n\tif t1.ID != 1 || t1.Title != "第一条任务" || t1.Done {\n\t\tt.Fatalf("新增任务字段不符合预期: %+v", t1)\n\t}\n\n\t// 3. 验证标记完成\n\tcompleted, err := mgr.Complete(t1.ID)\n\tif err != nil || !completed.Done {\n\t\tt.Fatalf("Complete 失败: task=%+v, err=%v", completed, err)\n\t}\n\n\t// 4. 验证操作不存在的任务返回 ErrNotFound\n\tif _, err := mgr.Complete(999); !errors.Is(err, ErrNotFound) {\n\t\tt.Fatalf("期望 Complete(999) 返回 ErrNotFound，实际得到: %v", err)\n\t}\n\tif err := mgr.Delete(999); !errors.Is(err, ErrNotFound) {\n\t\tt.Fatalf("期望 Delete(999) 返回 ErrNotFound，实际得到: %v", err)\n\t}\n\n\t// 5. 验证删除任务\n\tif err := mgr.Delete(t1.ID); err != nil {\n\t\tt.Fatalf("Delete 失败: %v", err)\n\t}\n\tif got := len(mgr.List()); got != 0 {\n\t\tt.Fatalf("删除后期望任务数为 0，实际为 %d", got)\n\t}\n}\n\n// TestFileStoragePersistenceAndCorruption 验证文件持久化恢复与损坏检测\nfunc TestFileStoragePersistenceAndCorruption(t *testing.T) {\n\ttmpDir := t.TempDir()\n\tfilePath := filepath.Join(tmpDir, "tasks.json")\n\tstore := NewFileStorage(filePath)\n\n\t// 1. 首次启动（文件不存在）应成功且列表为空\n\tmgr1, err := NewManager(store)\n\tif err != nil {\n\t\tt.Fatalf("首次初始化失败: %v", err)\n\t}\n\tt1, _ := mgr1.Add("持久化任务 A")\n\tt2, _ := mgr1.Add("持久化任务 B")\n\t_, _ = mgr1.Complete(t1.ID)\n\n\t// 2. 模拟服务重启：用同一个文件重新创建 Manager\n\tmgr2, err := NewManager(store)\n\tif err != nil {\n\t\tt.Fatalf("重启加载失败: %v", err)\n\t}\n\tlist := mgr2.List()\n\tif len(list) != 2 || !list[0].Done || list[1].ID != t2.ID {\n\t\tt.Fatalf("重启后恢复的数据不匹配: %+v", list)\n\t}\n\n\t// 3. 重启后再新增任务，ID 应从 3 继续递增\n\tt3, err := mgr2.Add("重启后新任务 C")\n\tif err != nil || t3.ID != 3 {\n\t\tt.Fatalf("期望新任务 ID 为 3，实际得到: %+v, err=%v", t3, err)\n\t}\n\n\t// 4. 模拟文件内容损坏，验证能够识别并报错\n\tif err := os.WriteFile(filePath, []byte("{corrupted json"), 0644); err != nil {\n\t\tt.Fatalf("写入损坏文件失败: %v", err)\n\t}\n\tif _, err := NewManager(store); err == nil {\n\t\tt.Fatal("期望加载损坏的 JSON 文件时返回错误，但返回了 nil")\n\t}\n}\n\n// TestManagerConcurrentAccess 验证多 goroutine 并发读写下的安全性（配合 go test -race）\nfunc TestManagerConcurrentAccess(t *testing.T) {\n\ttmpDir := t.TempDir()\n\tstore := NewFileStorage(filepath.Join(tmpDir, "concurrent_tasks.json"))\n\tmgr, err := NewManager(store)\n\tif err != nil {\n\t\tt.Fatalf("初始化失败: %v", err)\n\t}\n\n\tconst workers = 20\n\tvar wg sync.WaitGroup\n\twg.Add(workers)\n\n\tfor i := 0; i < workers; i++ {\n\t\tgo func() {\n\t\t\tdefer wg.Done()\n\t\t\tcreated, err := mgr.Add("并发任务")\n\t\t\tif err != nil {\n\t\t\t\tt.Errorf("并发 Add 失败: %v", err)\n\t\t\t\treturn\n\t\t\t}\n\t\t\t_ = mgr.List()\n\t\t\tif _, err := mgr.Complete(created.ID); err != nil {\n\t\t\t\tt.Errorf("并发 Complete 失败: %v", err)\n\t\t\t}\n\t\t}()\n\t}\n\n\twg.Wait()\n\n\ttasks := mgr.List()\n\tif len(tasks) != workers {\n\t\tt.Fatalf("期望最终任务数量为 %d，实际为 %d", workers, len(tasks))\n\t}\n}\n',
    'server/server.go':
      'package server\n\nimport (\n\t"encoding/json"\n\t"errors"\n\t"net/http"\n\t"strconv"\n\n\t"example.com/taskmgr/task"\n)\n\n// TaskServer 封装任务管理的 HTTP 路由与处理器\ntype TaskServer struct {\n\tmanager *task.Manager\n\tmux     *http.ServeMux\n}\n\n// NewTaskServer 创建 TaskServer 并注册所有路由规则\nfunc NewTaskServer(manager *task.Manager) *TaskServer {\n\ts := &TaskServer{\n\t\tmanager: manager,\n\t\tmux:     http.NewServeMux(),\n\t}\n\ts.registerRoutes()\n\treturn s\n}\n\nfunc (s *TaskServer) registerRoutes() {\n\ts.mux.HandleFunc("GET /__go-learning/health", func(w http.ResponseWriter, r *http.Request) {\n\t\tw.Header().Set("X-Delivery-Go-Learning", "taskmgr")\n\t\tw.WriteHeader(http.StatusNoContent)\n\t})\n\ts.mux.HandleFunc("GET /tasks", s.handleListTasks)\n\ts.mux.HandleFunc("POST /tasks", s.handleCreateTask)\n\ts.mux.HandleFunc("PATCH /tasks/{id}/done", s.handleCompleteTask)\n\ts.mux.HandleFunc("DELETE /tasks/{id}", s.handleDeleteTask)\n}\n\n// ServeHTTP 实现 http.Handler 接口，使 TaskServer 可直接传给 http.ListenAndServe 或 httptest\nfunc (s *TaskServer) ServeHTTP(w http.ResponseWriter, r *http.Request) {\n\ts.mux.ServeHTTP(w, r)\n}\n\n// createTaskRequest 定义 POST /tasks 的请求体结构\ntype createTaskRequest struct {\n\tTitle string `json:"title"`\n}\n\n// errorResponse 定义统一的错误响应 JSON 结构\ntype errorResponse struct {\n\tError string `json:"error"`\n}\n\n// messageResponse 定义通用操作成功提示 JSON 结构\ntype messageResponse struct {\n\tMessage string `json:"message"`\n}\n\n// writeJSON 统一设置 JSON 响应头、状态码并输出编码后的 JSON\nfunc writeJSON(w http.ResponseWriter, status int, data any) {\n\tw.Header().Set("Content-Type", "application/json; charset=utf-8")\n\tw.WriteHeader(status)\n\t_ = json.NewEncoder(w).Encode(data)\n}\n\nfunc writeError(w http.ResponseWriter, status int, msg string) {\n\twriteJSON(w, status, errorResponse{Error: msg})\n}\n\n// parseID 校验并解析路径参数中的任务 ID（要求必须为正整数）\nfunc parseID(r *http.Request) (int, error) {\n\trawID := r.PathValue("id")\n\tid, err := strconv.Atoi(rawID)\n\tif err != nil || id <= 0 {\n\t\treturn 0, errors.New("任务 ID 必须是大于 0 的整数")\n\t}\n\treturn id, nil\n}\n\n// handleListTasks 处理 GET /tasks\nfunc (s *TaskServer) handleListTasks(w http.ResponseWriter, r *http.Request) {\n\ttasks := s.manager.List()\n\twriteJSON(w, http.StatusOK, tasks)\n}\n\n// handleCreateTask 处理 POST /tasks\nfunc (s *TaskServer) handleCreateTask(w http.ResponseWriter, r *http.Request) {\n\tdefer r.Body.Close()\n\n\tvar req createTaskRequest\n\tdec := json.NewDecoder(r.Body)\n\tif err := dec.Decode(&req); err != nil {\n\t\twriteError(w, http.StatusBadRequest, "请求体必须是合法的 JSON 格式")\n\t\treturn\n\t}\n\n\tcreated, err := s.manager.Add(req.Title)\n\tif err != nil {\n\t\tif errors.Is(err, task.ErrInvalidTitle) {\n\t\t\twriteError(w, http.StatusBadRequest, err.Error())\n\t\t\treturn\n\t\t}\n\t\twriteError(w, http.StatusInternalServerError, "保存任务失败")\n\t\treturn\n\t}\n\n\twriteJSON(w, http.StatusCreated, created)\n}\n\n// handleCompleteTask 处理 PATCH /tasks/{id}/done\nfunc (s *TaskServer) handleCompleteTask(w http.ResponseWriter, r *http.Request) {\n\tid, err := parseID(r)\n\tif err != nil {\n\t\twriteError(w, http.StatusBadRequest, err.Error())\n\t\treturn\n\t}\n\n\tupdated, err := s.manager.Complete(id)\n\tif err != nil {\n\t\tif errors.Is(err, task.ErrNotFound) {\n\t\t\twriteError(w, http.StatusNotFound, "指定的任务不存在")\n\t\t\treturn\n\t\t}\n\t\twriteError(w, http.StatusInternalServerError, "更新任务状态失败")\n\t\treturn\n\t}\n\n\twriteJSON(w, http.StatusOK, updated)\n}\n\n// handleDeleteTask 处理 DELETE /tasks/{id}\nfunc (s *TaskServer) handleDeleteTask(w http.ResponseWriter, r *http.Request) {\n\tid, err := parseID(r)\n\tif err != nil {\n\t\twriteError(w, http.StatusBadRequest, err.Error())\n\t\treturn\n\t}\n\n\tif err := s.manager.Delete(id); err != nil {\n\t\tif errors.Is(err, task.ErrNotFound) {\n\t\t\twriteError(w, http.StatusNotFound, "指定的任务不存在")\n\t\t\treturn\n\t\t}\n\t\twriteError(w, http.StatusInternalServerError, "删除任务失败")\n\t\treturn\n\t}\n\n\twriteJSON(w, http.StatusOK, messageResponse{Message: "任务已删除"})\n}\n',
    'server/server_test.go':
      'package server\n\nimport (\n\t"bytes"\n\t"encoding/json"\n\t"fmt"\n\t"net/http"\n\t"net/http/httptest"\n\t"path/filepath"\n\t"sync"\n\t"testing"\n\n\t"example.com/taskmgr/task"\n)\n\nfunc setupTestServer(t *testing.T) *TaskServer {\n\tt.Helper()\n\tstore := task.NewFileStorage(filepath.Join(t.TempDir(), "test_tasks.json"))\n\tmgr, err := task.NewManager(store)\n\tif err != nil {\n\t\tt.Fatalf("创建 Manager 失败: %v", err)\n\t}\n\treturn NewTaskServer(mgr)\n}\n\n// TestTaskServerEndToEnd 验证 HTTP 增删改查及异常输入状态码\nfunc TestTaskServerEndToEnd(t *testing.T) {\n\tsrv := setupTestServer(t)\n\n\t// 1. POST /tasks 创建任务 -> 期望 201 Created\n\treqBody := bytes.NewBufferString(`{"title":"编写 HTTP 测试"}`)\n\treq := httptest.NewRequest(http.MethodPost, "/tasks", reqBody)\n\trec := httptest.NewRecorder()\n\tsrv.ServeHTTP(rec, req)\n\n\tif rec.Code != http.StatusCreated {\n\t\tt.Fatalf("期望状态码 201，实际得到 %d, 响应: %s", rec.Code, rec.Body.String())\n\t}\n\n\tvar created task.Task\n\tif err := json.Unmarshal(rec.Body.Bytes(), &created); err != nil {\n\t\tt.Fatalf("解析创建响应失败: %v", err)\n\t}\n\tif created.ID != 1 || created.Title != "编写 HTTP 测试" || created.Done {\n\t\tt.Fatalf("创建的任务内容不符: %+v", created)\n\t}\n\n\t// 2. POST /tasks 传入空标题 -> 期望 400 Bad Request\n\tbadReq := httptest.NewRequest(http.MethodPost, "/tasks", bytes.NewBufferString(`{"title":"  "}`))\n\tbadRec := httptest.NewRecorder()\n\tsrv.ServeHTTP(badRec, badReq)\n\tif badRec.Code != http.StatusBadRequest {\n\t\tt.Fatalf("空标题期望状态码 400，实际得到 %d", badRec.Code)\n\t}\n\n\t// 3. PATCH /tasks/1/done 标记完成 -> 期望 200 OK\n\tpatchReq := httptest.NewRequest(http.MethodPatch, "/tasks/1/done", nil)\n\tpatchRec := httptest.NewRecorder()\n\tsrv.ServeHTTP(patchRec, patchReq)\n\tif patchRec.Code != http.StatusOK {\n\t\tt.Fatalf("完成任务期望状态码 200，实际得到 %d", patchRec.Code)\n\t}\n\n\t// 4. PATCH /tasks/999/done 不存在的任务 -> 期望 404 Not Found\n\tnotFoundReq := httptest.NewRequest(http.MethodPatch, "/tasks/999/done", nil)\n\tnotFoundRec := httptest.NewRecorder()\n\tsrv.ServeHTTP(notFoundRec, notFoundReq)\n\tif notFoundRec.Code != http.StatusNotFound {\n\t\tt.Fatalf("不存在的任务期望状态码 404，实际得到 %d", notFoundRec.Code)\n\t}\n\n\t// 5. DELETE /tasks/1 删除任务 -> 期望 200 OK\n\tdelReq := httptest.NewRequest(http.MethodDelete, "/tasks/1", nil)\n\tdelRec := httptest.NewRecorder()\n\tsrv.ServeHTTP(delRec, delReq)\n\tif delRec.Code != http.StatusOK {\n\t\tt.Fatalf("删除任务期望状态码 200，实际得到 %d", delRec.Code)\n\t}\n\n\t// 6. GET /tasks 确认列表已清空 -> 期望 200 OK 且长度为 0\n\tlistReq := httptest.NewRequest(http.MethodGet, "/tasks", nil)\n\tlistRec := httptest.NewRecorder()\n\tsrv.ServeHTTP(listRec, listReq)\n\tvar list []task.Task\n\t_ = json.Unmarshal(listRec.Body.Bytes(), &list)\n\tif len(list) != 0 {\n\t\tt.Fatalf("删除后期望列表为空，实际得到: %+v", list)\n\t}\n}\n\n// TestTaskServerConcurrentRequests 验证并发 HTTP 请求不会触发数据竞争\nfunc TestTaskServerConcurrentRequests(t *testing.T) {\n\tsrv := setupTestServer(t)\n\n\tconst total = 15\n\tvar wg sync.WaitGroup\n\twg.Add(total)\n\n\tfor i := 0; i < total; i++ {\n\t\tgo func(idx int) {\n\t\t\tdefer wg.Done()\n\t\t\tpayload := fmt.Sprintf(`{"title":"并发HTTP任务-%d"}`, idx)\n\t\t\tpostReq := httptest.NewRequest(http.MethodPost, "/tasks", bytes.NewBufferString(payload))\n\t\t\tpostRec := httptest.NewRecorder()\n\t\t\tsrv.ServeHTTP(postRec, postReq)\n\t\t\tif postRec.Code != http.StatusCreated {\n\t\t\t\tt.Errorf("并发 POST 状态码异常: %d", postRec.Code)\n\t\t\t}\n\n\t\t\tgetReq := httptest.NewRequest(http.MethodGet, "/tasks", nil)\n\t\t\tgetRec := httptest.NewRecorder()\n\t\t\tsrv.ServeHTTP(getRec, getReq)\n\t\t\tif getRec.Code != http.StatusOK {\n\t\t\t\tt.Errorf("并发 GET 状态码异常: %d", getRec.Code)\n\t\t\t}\n\t\t}(i)\n\t}\n\n\twg.Wait()\n}\n'
  },
  'day7-graduation': {
    'go.mod': 'module example.com/taskmgr\n\ngo 1.22\n',
    'main.go':
      'package main\n\nimport (\n\t"fmt"\n\t"log"\n\t"net/http"\n\t"os"\n\n\t"example.com/taskmgr/server"\n\t"example.com/taskmgr/task"\n)\n\nfunc main() {\n\tdataFile := "tasks.json"\n\tif envFile := os.Getenv("TASK_FILE"); envFile != "" {\n\t\tdataFile = envFile\n\t}\n\n\taddr := "127.0.0.1:8080"\n\tif envAddr := os.Getenv("TASK_ADDR"); envAddr != "" {\n\t\taddr = envAddr\n\t}\n\n\tstorage := task.NewFileStorage(dataFile)\n\tmgr, err := task.NewManager(storage)\n\tif err != nil {\n\t\tlog.Fatalf("初始化任务管理器失败: %v", err)\n\t}\n\n\tsrv := server.NewTaskServer(mgr)\n\tfmt.Printf("TaskMgr HTTP 服务已启动，监听地址 http://localhost%s (数据文件: %s)\\n", addr, dataFile)\n\tif err := http.ListenAndServe(addr, srv); err != nil {\n\t\tlog.Fatalf("HTTP 服务异常退出: %v", err)\n\t}\n}\n',
    'task/task.go':
      'package task\n\nimport (\n\t"errors"\n\t"fmt"\n\t"strings"\n\t"sync"\n)\n\nvar (\n\tErrNotFound     = errors.New("任务不存在")\n\tErrInvalidTitle = errors.New("任务标题不能为空")\n)\n\n// Task 表示单条任务，带有 JSON 序列化标签\ntype Task struct {\n\tID    int    `json:"id"`\n\tTitle string `json:"title"`\n\tDone  bool   `json:"done"`\n}\n\n// Storage 定义任务持久化的最小契约接口\ntype Storage interface {\n\tLoad() ([]Task, error)\n\tSave(tasks []Task) error\n}\n\n// Manager 负责管理任务的增删改查，内置互斥锁保证并发安全\ntype Manager struct {\n\tmu      sync.Mutex\n\ttasks   []Task\n\tnextID  int\n\tstorage Storage\n}\n\n// NewManager 创建并初始化任务管理器\nfunc NewManager(storage Storage) (*Manager, error) {\n\tloaded := make([]Task, 0)\n\tif storage != nil {\n\t\tvar err error\n\t\tloaded, err = storage.Load()\n\t\tif err != nil {\n\t\t\treturn nil, fmt.Errorf("初始化加载任务失败: %w", err)\n\t\t}\n\t}\n\n\tnextID := 1\n\tfor _, t := range loaded {\n\t\tif t.ID >= nextID {\n\t\t\tnextID = t.ID + 1\n\t\t}\n\t}\n\n\treturn &Manager{\n\t\ttasks:   loaded,\n\t\tnextID:  nextID,\n\t\tstorage: storage,\n\t}, nil\n}\n\n// saveTasks 将指定的任务切片持久化到存储层（调用方需已持有 m.mu 锁）\nfunc (m *Manager) saveTasks(tasks []Task) error {\n\tif m.storage == nil {\n\t\treturn nil\n\t}\n\tif err := m.storage.Save(tasks); err != nil {\n\t\treturn fmt.Errorf("保存任务数据失败: %w", err)\n\t}\n\treturn nil\n}\n\n// Add 校验标题并新增一条任务（并发安全，且在保存失败时保持原内存状态不变）\nfunc (m *Manager) Add(title string) (Task, error) {\n\tcleanTitle := strings.TrimSpace(title)\n\tif cleanTitle == "" {\n\t\treturn Task{}, ErrInvalidTitle\n\t}\n\n\tm.mu.Lock()\n\tdefer m.mu.Unlock()\n\n\tnewTask := Task{\n\t\tID:    m.nextID,\n\t\tTitle: cleanTitle,\n\t\tDone:  false,\n\t}\n\n\tupdated := make([]Task, len(m.tasks), len(m.tasks)+1)\n\tcopy(updated, m.tasks)\n\tupdated = append(updated, newTask)\n\n\tif err := m.saveTasks(updated); err != nil {\n\t\treturn Task{}, err\n\t}\n\n\tm.tasks = updated\n\tm.nextID++\n\treturn newTask, nil\n}\n\n// List 返回当前所有任务的副本切片（并发安全，防止外部读写底层数组引发竞争）\nfunc (m *Manager) List() []Task {\n\tm.mu.Lock()\n\tdefer m.mu.Unlock()\n\n\tresult := make([]Task, len(m.tasks))\n\tcopy(result, m.tasks)\n\treturn result\n}\n\n// Complete 根据 ID 将任务标记为已完成（并发安全，保存失败时回滚状态）\nfunc (m *Manager) Complete(id int) (Task, error) {\n\tm.mu.Lock()\n\tdefer m.mu.Unlock()\n\n\tfor i := range m.tasks {\n\t\tif m.tasks[i].ID == id {\n\t\t\tprevDone := m.tasks[i].Done\n\t\t\tm.tasks[i].Done = true\n\t\t\tif err := m.saveTasks(m.tasks); err != nil {\n\t\t\t\tm.tasks[i].Done = prevDone\n\t\t\t\treturn Task{}, err\n\t\t\t}\n\t\t\treturn m.tasks[i], nil\n\t\t}\n\t}\n\treturn Task{}, fmt.Errorf("完成任务 (ID=%d) 失败: %w", id, ErrNotFound)\n}\n\n// Delete 根据 ID 删除任务（并发安全，保存失败时不修改原切片）\nfunc (m *Manager) Delete(id int) error {\n\tm.mu.Lock()\n\tdefer m.mu.Unlock()\n\n\tfor i, t := range m.tasks {\n\t\tif t.ID == id {\n\t\t\tupdated := make([]Task, 0, len(m.tasks)-1)\n\t\t\tupdated = append(updated, m.tasks[:i]...)\n\t\t\tupdated = append(updated, m.tasks[i+1:]...)\n\n\t\t\tif err := m.saveTasks(updated); err != nil {\n\t\t\t\treturn err\n\t\t\t}\n\t\t\tm.tasks = updated\n\t\t\treturn nil\n\t\t}\n\t}\n\treturn fmt.Errorf("删除任务 (ID=%d) 失败: %w", id, ErrNotFound)\n}\n\n// ListByStatus 返回符合指定完成状态的任务列表副本（并发安全）\nfunc (m *Manager) ListByStatus(done bool) []Task {\n\tm.mu.Lock()\n\tdefer m.mu.Unlock()\n\n\tresult := make([]Task, 0)\n\tfor _, t := range m.tasks {\n\t\tif t.Done == done {\n\t\t\tresult = append(result, t)\n\t\t}\n\t}\n\treturn result\n}\n',
    'task/file_storage.go':
      'package task\n\nimport (\n\t"bytes"\n\t"encoding/json"\n\t"errors"\n\t"fmt"\n\t"os"\n)\n\n// FileStorage 实现 Storage 接口，将任务列表持久化到 JSON 文件\ntype FileStorage struct {\n\tfilePath string\n}\n\n// NewFileStorage 创建基于指定文件路径的 JSON 存储实例\nfunc NewFileStorage(filePath string) *FileStorage {\n\treturn &FileStorage{filePath: filePath}\n}\n\n// Load 从 JSON 文件加载任务列表\n// - 若文件不存在或为空文件，返回空切片且不报错\n// - 若 JSON 内容损坏，返回明确错误以防止静默覆盖原文件\nfunc (s *FileStorage) Load() ([]Task, error) {\n\tdata, err := os.ReadFile(s.filePath)\n\tif err != nil {\n\t\tif errors.Is(err, os.ErrNotExist) {\n\t\t\treturn []Task{}, nil\n\t\t}\n\t\treturn nil, fmt.Errorf("读取任务文件 %s 失败: %w", s.filePath, err)\n\t}\n\n\tif len(bytes.TrimSpace(data)) == 0 {\n\t\treturn []Task{}, nil\n\t}\n\n\tvar tasks []Task\n\tif err := json.Unmarshal(data, &tasks); err != nil {\n\t\treturn nil, fmt.Errorf("解析任务文件 %s 的 JSON 内容失败(文件可能已损坏): %w", s.filePath, err)\n\t}\n\n\tif tasks == nil {\n\t\treturn []Task{}, nil\n\t}\n\treturn tasks, nil\n}\n\n// Save 将任务列表安全写入 JSON 文件\n// 采用“写临时文件 -> Sync 刷盘 -> 显式检查 Close 错误 -> Rename 原子替换”策略\nfunc (s *FileStorage) Save(tasks []Task) error {\n\tdata, err := json.MarshalIndent(tasks, "", "  ")\n\tif err != nil {\n\t\treturn fmt.Errorf("序列化任务列表为 JSON 失败: %w", err)\n\t}\n\tdata = append(data, \'\\n\')\n\n\ttmpPath := s.filePath + ".tmp"\n\tf, err := os.OpenFile(tmpPath, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0644)\n\tif err != nil {\n\t\treturn fmt.Errorf("创建临时文件 %s 失败: %w", tmpPath, err)\n\t}\n\n\t// 若后续步骤出错，确保关闭文件句柄并清理残留的临时文件\n\twriteErr := func() error {\n\t\tif _, err := f.Write(data); err != nil {\n\t\t\t_ = f.Close()\n\t\t\treturn fmt.Errorf("写入数据到临时文件 %s 失败: %w", tmpPath, err)\n\t\t}\n\t\tif err := f.Sync(); err != nil {\n\t\t\t_ = f.Close()\n\t\t\treturn fmt.Errorf("刷盘临时文件 %s 失败: %w", tmpPath, err)\n\t\t}\n\t\tif err := f.Close(); err != nil {\n\t\t\treturn fmt.Errorf("关闭临时文件 %s 失败: %w", tmpPath, err)\n\t\t}\n\t\treturn nil\n\t}()\n\n\tif writeErr != nil {\n\t\t_ = os.Remove(tmpPath)\n\t\treturn writeErr\n\t}\n\n\tif err := os.Rename(tmpPath, s.filePath); err != nil {\n\t\t_ = os.Remove(tmpPath)\n\t\treturn fmt.Errorf("替换任务文件 %s 失败: %w", s.filePath, err)\n\t}\n\n\treturn nil\n}\n',
    'task/task_test.go':
      'package task\n\nimport (\n\t"errors"\n\t"os"\n\t"path/filepath"\n\t"sync"\n\t"testing"\n)\n\n// TestManagerCRUDAndValidation 验证任务的增、查、完成、删除及错误分支\nfunc TestManagerCRUDAndValidation(t *testing.T) {\n\tmgr, err := NewManager(nil)\n\tif err != nil {\n\t\tt.Fatalf("NewManager 失败: %v", err)\n\t}\n\n\t// 1. 验证空白标题返回 ErrInvalidTitle\n\tif _, err := mgr.Add("   "); !errors.Is(err, ErrInvalidTitle) {\n\t\tt.Fatalf("期望返回 ErrInvalidTitle，实际得到: %v", err)\n\t}\n\n\t// 2. 验证正常新增\n\tt1, err := mgr.Add("第一条任务")\n\tif err != nil {\n\t\tt.Fatalf("Add 失败: %v", err)\n\t}\n\tif t1.ID != 1 || t1.Title != "第一条任务" || t1.Done {\n\t\tt.Fatalf("新增任务字段不符合预期: %+v", t1)\n\t}\n\n\t// 3. 验证标记完成\n\tcompleted, err := mgr.Complete(t1.ID)\n\tif err != nil || !completed.Done {\n\t\tt.Fatalf("Complete 失败: task=%+v, err=%v", completed, err)\n\t}\n\n\t// 4. 验证操作不存在的任务返回 ErrNotFound\n\tif _, err := mgr.Complete(999); !errors.Is(err, ErrNotFound) {\n\t\tt.Fatalf("期望 Complete(999) 返回 ErrNotFound，实际得到: %v", err)\n\t}\n\tif err := mgr.Delete(999); !errors.Is(err, ErrNotFound) {\n\t\tt.Fatalf("期望 Delete(999) 返回 ErrNotFound，实际得到: %v", err)\n\t}\n\n\t// 5. 验证删除任务\n\tif err := mgr.Delete(t1.ID); err != nil {\n\t\tt.Fatalf("Delete 失败: %v", err)\n\t}\n\tif got := len(mgr.List()); got != 0 {\n\t\tt.Fatalf("删除后期望任务数为 0，实际为 %d", got)\n\t}\n}\n\n// TestFileStoragePersistenceAndCorruption 验证文件持久化恢复与损坏检测\nfunc TestFileStoragePersistenceAndCorruption(t *testing.T) {\n\ttmpDir := t.TempDir()\n\tfilePath := filepath.Join(tmpDir, "tasks.json")\n\tstore := NewFileStorage(filePath)\n\n\t// 1. 首次启动（文件不存在）应成功且列表为空\n\tmgr1, err := NewManager(store)\n\tif err != nil {\n\t\tt.Fatalf("首次初始化失败: %v", err)\n\t}\n\tt1, _ := mgr1.Add("持久化任务 A")\n\tt2, _ := mgr1.Add("持久化任务 B")\n\t_, _ = mgr1.Complete(t1.ID)\n\n\t// 2. 模拟服务重启：用同一个文件重新创建 Manager\n\tmgr2, err := NewManager(store)\n\tif err != nil {\n\t\tt.Fatalf("重启加载失败: %v", err)\n\t}\n\tlist := mgr2.List()\n\tif len(list) != 2 || !list[0].Done || list[1].ID != t2.ID {\n\t\tt.Fatalf("重启后恢复的数据不匹配: %+v", list)\n\t}\n\n\t// 3. 重启后再新增任务，ID 应从 3 继续递增\n\tt3, err := mgr2.Add("重启后新任务 C")\n\tif err != nil || t3.ID != 3 {\n\t\tt.Fatalf("期望新任务 ID 为 3，实际得到: %+v, err=%v", t3, err)\n\t}\n\n\t// 4. 模拟文件内容损坏，验证能够识别并报错\n\tif err := os.WriteFile(filePath, []byte("{corrupted json"), 0644); err != nil {\n\t\tt.Fatalf("写入损坏文件失败: %v", err)\n\t}\n\tif _, err := NewManager(store); err == nil {\n\t\tt.Fatal("期望加载损坏的 JSON 文件时返回错误，但返回了 nil")\n\t}\n}\n\n// TestManagerConcurrentAccess 验证多 goroutine 并发读写下的安全性（配合 go test -race）\nfunc TestManagerConcurrentAccess(t *testing.T) {\n\ttmpDir := t.TempDir()\n\tstore := NewFileStorage(filepath.Join(tmpDir, "concurrent_tasks.json"))\n\tmgr, err := NewManager(store)\n\tif err != nil {\n\t\tt.Fatalf("初始化失败: %v", err)\n\t}\n\n\tconst workers = 20\n\tvar wg sync.WaitGroup\n\twg.Add(workers)\n\n\tfor i := 0; i < workers; i++ {\n\t\tgo func() {\n\t\t\tdefer wg.Done()\n\t\t\tcreated, err := mgr.Add("并发任务")\n\t\t\tif err != nil {\n\t\t\t\tt.Errorf("并发 Add 失败: %v", err)\n\t\t\t\treturn\n\t\t\t}\n\t\t\t_ = mgr.List()\n\t\t\tif _, err := mgr.Complete(created.ID); err != nil {\n\t\t\t\tt.Errorf("并发 Complete 失败: %v", err)\n\t\t\t}\n\t\t}()\n\t}\n\n\twg.Wait()\n\n\ttasks := mgr.List()\n\tif len(tasks) != workers {\n\t\tt.Fatalf("期望最终任务数量为 %d，实际为 %d", workers, len(tasks))\n\t}\n}\n',
    'server/server.go':
      'package server\n\nimport (\n\t"encoding/json"\n\t"errors"\n\t"net/http"\n\t"strconv"\n\n\t"example.com/taskmgr/task"\n)\n\n// TaskServer 封装任务管理的 HTTP 路由与处理器\ntype TaskServer struct {\n\tmanager *task.Manager\n\tmux     *http.ServeMux\n}\n\n// NewTaskServer 创建 TaskServer 并注册所有路由规则\nfunc NewTaskServer(manager *task.Manager) *TaskServer {\n\ts := &TaskServer{\n\t\tmanager: manager,\n\t\tmux:     http.NewServeMux(),\n\t}\n\ts.registerRoutes()\n\treturn s\n}\n\nfunc (s *TaskServer) registerRoutes() {\n\ts.mux.HandleFunc("GET /__go-learning/health", func(w http.ResponseWriter, r *http.Request) {\n\t\tw.Header().Set("X-Delivery-Go-Learning", "taskmgr")\n\t\tw.WriteHeader(http.StatusNoContent)\n\t})\n\ts.mux.HandleFunc("GET /tasks", s.handleListTasks)\n\ts.mux.HandleFunc("POST /tasks", s.handleCreateTask)\n\ts.mux.HandleFunc("PATCH /tasks/{id}/done", s.handleCompleteTask)\n\ts.mux.HandleFunc("DELETE /tasks/{id}", s.handleDeleteTask)\n}\n\n// ServeHTTP 实现 http.Handler 接口，使 TaskServer 可直接传给 http.ListenAndServe 或 httptest\nfunc (s *TaskServer) ServeHTTP(w http.ResponseWriter, r *http.Request) {\n\ts.mux.ServeHTTP(w, r)\n}\n\n// createTaskRequest 定义 POST /tasks 的请求体结构\ntype createTaskRequest struct {\n\tTitle string `json:"title"`\n}\n\n// errorResponse 定义统一的错误响应 JSON 结构\ntype errorResponse struct {\n\tError string `json:"error"`\n}\n\n// messageResponse 定义通用操作成功提示 JSON 结构\ntype messageResponse struct {\n\tMessage string `json:"message"`\n}\n\n// writeJSON 统一设置 JSON 响应头、状态码并输出编码后的 JSON\nfunc writeJSON(w http.ResponseWriter, status int, data any) {\n\tw.Header().Set("Content-Type", "application/json; charset=utf-8")\n\tw.WriteHeader(status)\n\t_ = json.NewEncoder(w).Encode(data)\n}\n\nfunc writeError(w http.ResponseWriter, status int, msg string) {\n\twriteJSON(w, status, errorResponse{Error: msg})\n}\n\n// parseID 校验并解析路径参数中的任务 ID（要求必须为正整数）\nfunc parseID(r *http.Request) (int, error) {\n\trawID := r.PathValue("id")\n\tid, err := strconv.Atoi(rawID)\n\tif err != nil || id <= 0 {\n\t\treturn 0, errors.New("任务 ID 必须是大于 0 的整数")\n\t}\n\treturn id, nil\n}\n\n// handleListTasks 处理 GET /tasks\nfunc (s *TaskServer) handleListTasks(w http.ResponseWriter, r *http.Request) {\n\tdoneParam := r.URL.Query().Get("done")\n\tif doneParam == "" {\n\t\twriteJSON(w, http.StatusOK, s.manager.List())\n\t\treturn\n\t}\n\n\tswitch doneParam {\n\tcase "true":\n\t\twriteJSON(w, http.StatusOK, s.manager.ListByStatus(true))\n\tcase "false":\n\t\twriteJSON(w, http.StatusOK, s.manager.ListByStatus(false))\n\tdefault:\n\t\twriteError(w, http.StatusBadRequest, "done 参数仅支持 true 或 false")\n\t}\n}\n\n// handleCreateTask 处理 POST /tasks\nfunc (s *TaskServer) handleCreateTask(w http.ResponseWriter, r *http.Request) {\n\tdefer r.Body.Close()\n\n\tvar req createTaskRequest\n\tdec := json.NewDecoder(r.Body)\n\tif err := dec.Decode(&req); err != nil {\n\t\twriteError(w, http.StatusBadRequest, "请求体必须是合法的 JSON 格式")\n\t\treturn\n\t}\n\n\tcreated, err := s.manager.Add(req.Title)\n\tif err != nil {\n\t\tif errors.Is(err, task.ErrInvalidTitle) {\n\t\t\twriteError(w, http.StatusBadRequest, err.Error())\n\t\t\treturn\n\t\t}\n\t\twriteError(w, http.StatusInternalServerError, "保存任务失败")\n\t\treturn\n\t}\n\n\twriteJSON(w, http.StatusCreated, created)\n}\n\n// handleCompleteTask 处理 PATCH /tasks/{id}/done\nfunc (s *TaskServer) handleCompleteTask(w http.ResponseWriter, r *http.Request) {\n\tid, err := parseID(r)\n\tif err != nil {\n\t\twriteError(w, http.StatusBadRequest, err.Error())\n\t\treturn\n\t}\n\n\tupdated, err := s.manager.Complete(id)\n\tif err != nil {\n\t\tif errors.Is(err, task.ErrNotFound) {\n\t\t\twriteError(w, http.StatusNotFound, "指定的任务不存在")\n\t\t\treturn\n\t\t}\n\t\twriteError(w, http.StatusInternalServerError, "更新任务状态失败")\n\t\treturn\n\t}\n\n\twriteJSON(w, http.StatusOK, updated)\n}\n\n// handleDeleteTask 处理 DELETE /tasks/{id}\nfunc (s *TaskServer) handleDeleteTask(w http.ResponseWriter, r *http.Request) {\n\tid, err := parseID(r)\n\tif err != nil {\n\t\twriteError(w, http.StatusBadRequest, err.Error())\n\t\treturn\n\t}\n\n\tif err := s.manager.Delete(id); err != nil {\n\t\tif errors.Is(err, task.ErrNotFound) {\n\t\t\twriteError(w, http.StatusNotFound, "指定的任务不存在")\n\t\t\treturn\n\t\t}\n\t\twriteError(w, http.StatusInternalServerError, "删除任务失败")\n\t\treturn\n\t}\n\n\twriteJSON(w, http.StatusOK, messageResponse{Message: "任务已删除"})\n}\n',
    'server/server_test.go':
      'package server\n\nimport (\n\t"bytes"\n\t"encoding/json"\n\t"fmt"\n\t"net/http"\n\t"net/http/httptest"\n\t"path/filepath"\n\t"sync"\n\t"testing"\n\n\t"example.com/taskmgr/task"\n)\n\nfunc setupTestServer(t *testing.T) *TaskServer {\n\tt.Helper()\n\tstore := task.NewFileStorage(filepath.Join(t.TempDir(), "test_tasks.json"))\n\tmgr, err := task.NewManager(store)\n\tif err != nil {\n\t\tt.Fatalf("创建 Manager 失败: %v", err)\n\t}\n\treturn NewTaskServer(mgr)\n}\n\n// TestTaskServerEndToEnd 验证 HTTP 增删改查及异常输入状态码\nfunc TestTaskServerEndToEnd(t *testing.T) {\n\tsrv := setupTestServer(t)\n\n\t// 1. POST /tasks 创建任务 -> 期望 201 Created\n\treqBody := bytes.NewBufferString(`{"title":"编写 HTTP 测试"}`)\n\treq := httptest.NewRequest(http.MethodPost, "/tasks", reqBody)\n\trec := httptest.NewRecorder()\n\tsrv.ServeHTTP(rec, req)\n\n\tif rec.Code != http.StatusCreated {\n\t\tt.Fatalf("期望状态码 201，实际得到 %d, 响应: %s", rec.Code, rec.Body.String())\n\t}\n\n\tvar created task.Task\n\tif err := json.Unmarshal(rec.Body.Bytes(), &created); err != nil {\n\t\tt.Fatalf("解析创建响应失败: %v", err)\n\t}\n\tif created.ID != 1 || created.Title != "编写 HTTP 测试" || created.Done {\n\t\tt.Fatalf("创建的任务内容不符: %+v", created)\n\t}\n\n\t// 2. POST /tasks 传入空标题 -> 期望 400 Bad Request\n\tbadReq := httptest.NewRequest(http.MethodPost, "/tasks", bytes.NewBufferString(`{"title":"  "}`))\n\tbadRec := httptest.NewRecorder()\n\tsrv.ServeHTTP(badRec, badReq)\n\tif badRec.Code != http.StatusBadRequest {\n\t\tt.Fatalf("空标题期望状态码 400，实际得到 %d", badRec.Code)\n\t}\n\n\t// 3. PATCH /tasks/1/done 标记完成 -> 期望 200 OK\n\tpatchReq := httptest.NewRequest(http.MethodPatch, "/tasks/1/done", nil)\n\tpatchRec := httptest.NewRecorder()\n\tsrv.ServeHTTP(patchRec, patchReq)\n\tif patchRec.Code != http.StatusOK {\n\t\tt.Fatalf("完成任务期望状态码 200，实际得到 %d", patchRec.Code)\n\t}\n\n\t// 4. PATCH /tasks/999/done 不存在的任务 -> 期望 404 Not Found\n\tnotFoundReq := httptest.NewRequest(http.MethodPatch, "/tasks/999/done", nil)\n\tnotFoundRec := httptest.NewRecorder()\n\tsrv.ServeHTTP(notFoundRec, notFoundReq)\n\tif notFoundRec.Code != http.StatusNotFound {\n\t\tt.Fatalf("不存在的任务期望状态码 404，实际得到 %d", notFoundRec.Code)\n\t}\n\n\t// 5. DELETE /tasks/1 删除任务 -> 期望 200 OK\n\tdelReq := httptest.NewRequest(http.MethodDelete, "/tasks/1", nil)\n\tdelRec := httptest.NewRecorder()\n\tsrv.ServeHTTP(delRec, delReq)\n\tif delRec.Code != http.StatusOK {\n\t\tt.Fatalf("删除任务期望状态码 200，实际得到 %d", delRec.Code)\n\t}\n\n\t// 6. GET /tasks 确认列表已清空 -> 期望 200 OK 且长度为 0\n\tlistReq := httptest.NewRequest(http.MethodGet, "/tasks", nil)\n\tlistRec := httptest.NewRecorder()\n\tsrv.ServeHTTP(listRec, listReq)\n\tvar list []task.Task\n\t_ = json.Unmarshal(listRec.Body.Bytes(), &list)\n\tif len(list) != 0 {\n\t\tt.Fatalf("删除后期望列表为空，实际得到: %+v", list)\n\t}\n}\n\n// TestTaskServerConcurrentRequests 验证并发 HTTP 请求不会触发数据竞争\nfunc TestTaskServerConcurrentRequests(t *testing.T) {\n\tsrv := setupTestServer(t)\n\n\tconst total = 15\n\tvar wg sync.WaitGroup\n\twg.Add(total)\n\n\tfor i := 0; i < total; i++ {\n\t\tgo func(idx int) {\n\t\t\tdefer wg.Done()\n\t\t\tpayload := fmt.Sprintf(`{"title":"并发HTTP任务-%d"}`, idx)\n\t\t\tpostReq := httptest.NewRequest(http.MethodPost, "/tasks", bytes.NewBufferString(payload))\n\t\t\tpostRec := httptest.NewRecorder()\n\t\t\tsrv.ServeHTTP(postRec, postReq)\n\t\t\tif postRec.Code != http.StatusCreated {\n\t\t\t\tt.Errorf("并发 POST 状态码异常: %d", postRec.Code)\n\t\t\t}\n\n\t\t\tgetReq := httptest.NewRequest(http.MethodGet, "/tasks", nil)\n\t\t\tgetRec := httptest.NewRecorder()\n\t\t\tsrv.ServeHTTP(getRec, getReq)\n\t\t\tif getRec.Code != http.StatusOK {\n\t\t\t\tt.Errorf("并发 GET 状态码异常: %d", getRec.Code)\n\t\t\t}\n\t\t}(i)\n\t}\n\n\twg.Wait()\n}\n'
  }
}

export const GO_DAYS_META: (GoDaySummary & { docFile: string; expectedRunOutput: string })[] = [
  {
    day: 1,
    id: 'day1',
    title: '第 1 天：环境与基本语法',
    shortTitle: '环境与基本语法',
    goal: '搭建 Go 开发环境，掌握模块、包、变量、条件、循环与多返回值函数，跑通第一个程序',
    estimatedHours: '2.0～2.5 小时',
    keywords: ['go mod', 'package main', 'var 与 :=', 'for 循环', '多返回值函数'],
    deliverable: '创建 example.com/taskmgr 模块，编写单文件 main.go 打印任务列表与进度统计',
    docFile: 'Day1-环境与基本语法.md',
    expectedRunOutput: `====================================
欢迎使用 TaskMgr 命令行任务管理
====================================
#1 [x] 已完成 - 安装 Go 开发环境并运行第一个程序
#2 [x] 已完成 - 学习 Go 变量、循环与多返回值函数
#3 [ ] 待办 - 完成第 1 天课后练习
------------------------------------
统计：共 3 项，已完成 2 项，待办 1 项
提示： 进展顺利，继续保持！`,
    checklist: [
      { id: 'd1-c1', text: '终端执行 go version 能看到 Go 版本号（建议 Go 1.22～1.27+）' },
      { id: 'd1-c2', text: '沙盒目录下存在 go.mod 和 main.go 两个文件' },
      { id: 'd1-c3', text: '执行 go run . 能正确打印 3 条任务及统计信息，无任何报错' },
      { id: 'd1-c4', text: '理解 var 与 := 的区别，理解为什么函数能返回 (int, string) 两个值' }
    ],
    exercises: [
      {
        id: 'd1-e1',
        level: '基础',
        title: '实现优先级标签函数 priorityLabel',
        description:
          '编写 priorityLabel(level int) string，当 level 为 1 返回 "【高优】"，2 返回 "【普通】"，其他返回 "【低优】"。'
      },
      {
        id: 'd1-e2',
        level: '进阶',
        title: '统计 1~100 偶数和与奇数个数',
        description:
          '使用 for 循环封装 sumEvenAndCountOdd(max int) (int, int)，同时返回偶数和与奇数个数。'
      },
      {
        id: 'd1-e3',
        level: '挑战',
        title: '实现任务标题校验函数 validateTitle',
        description:
          '编写 validateTitle(title string) (bool, string)，校验空字符串与超长（>60 字节）情况。'
      }
    ]
  },
  {
    day: 2,
    id: 'day2',
    title: '第 2 天：组织和处理数据',
    shortTitle: '切片、Map 与指针',
    goal: '理解切片扩容机制、map 安全读写、结构体与指针传递，在内存中实现任务增删改查',
    estimatedHours: '2.5～3.0 小时',
    keywords: ['切片 Slice', 'append 扩容', 'map 与 make', '结构体 struct', '指针 * 与 &'],
    deliverable: '定义 Task 与 TaskManager 结构体，在内存中实现任务的新增、查询、完成与删除',
    docFile: 'Day2-组织和处理数据.md',
    expectedRunOutput: `--- 1. 新增 3 条任务后 ---
#1 [ ] 待办 学习 Go 切片与底层数组机制
#2 [ ] 待办 理解结构体与指针传递
#3 [ ] 待办 清理临时测试任务

--- 2. 将任务 #1 标记为完成后 ---
操作成功：任务 #1 已标记为完成
#1 [x] 已完成 学习 Go 切片与底层数组机制
#2 [ ] 待办 理解结构体与指针传递
#3 [ ] 待办 清理临时测试任务

--- 3. 删除任务 #3 后 ---
操作成功：任务 #3 已删除
#1 [x] 已完成 学习 Go 切片与底层数组机制
#2 [ ] 待办 理解结构体与指针传递`,
    checklist: [
      { id: 'd2-c1', text: '能用自己的话解释为什么 append 必须写成 s = append(s, x)' },
      { id: 'd2-c2', text: '理解为什么 var m map[string]int 不先 make 就写入会触发 panic' },
      {
        id: 'd2-c3',
        text: '理解为什么修改结构体字段或遍历切片修改元素时需要使用指针或下标 slice[i]'
      },
      { id: 'd2-c4', text: '运行第 2 天代码能看到内存增、查、完成、删四个阶段的正确输出' }
    ],
    exercises: [
      {
        id: 'd2-e1',
        level: '基础',
        title: '使用指针重置任务状态 resetTask',
        description: '编写 resetTask(t *Task)，将任务的 Done 设为 false，并在标题前加上 "[重置] "。'
      },
      {
        id: 'd2-e2',
        level: '进阶',
        title: '使用 map 统计完成与待办数量',
        description:
          '编写 countByStatus(tasks []Task) map[string]int，返回 "done" 和 "pending" 的任务数。'
      },
      {
        id: 'd2-e3',
        level: '挑战',
        title: '实现按 ID 查找任务指针 findTaskByID',
        description:
          '编写 findTaskByID(mgr *TaskManager, id int) (*Task, bool)，返回原切片中元素的真实地址。'
      }
    ]
  },
  {
    day: 3,
    id: 'day3',
    title: '第 3 天：组织行为与处理错误',
    shortTitle: '方法、错误与接口',
    goal: '学会拆分包、定义方法接收者、显式处理 error、使用 defer 并通过 Storage 接口解耦存储',
    estimatedHours: '2.5～3.0 小时',
    keywords: ['指针接收者', 'error 与 %w', 'errors.Is', 'defer', 'Storage 接口'],
    deliverable: '拆分为 task 子包（task/task.go）与 main.go，定义哨兵错误与 Storage 接口',
    docFile: 'Day3-组织行为与处理错误.md',
    expectedRunOutput: `[演示完成] 函数即将退出（defer 执行）
新增成功: #1 拆分子包 task
新增成功: #2 学习显式错误处理与接口
[预期之中的拦截] 标题校验未通过：任务标题不能为空
[预期之中的拦截] 找不到指定任务：完成任务 (ID=99) 失败: 任务不存在

--- 当前任务列表 ---
#1 [x] 拆分子包 task
#2 [ ] 学习显式错误处理与接口`,
    checklist: [
      { id: 'd3-c1', text: '项目已拆分为 main.go 和 task/task.go，且包名与导出大小写正确' },
      {
        id: 'd3-c2',
        text: '理解 fmt.Errorf("...: %w", err) 包装错误与 errors.Is 判断哨兵错误的配合'
      },
      { id: 'd3-c3', text: '理解 defer 的后进先出与函数返回前执行机制' },
      { id: 'd3-c4', text: '理解 Storage 接口为什么能让 Manager 不依赖任何具体文件或数据库实现' }
    ],
    exercises: [
      {
        id: 'd3-e1',
        level: '基础',
        title: '为 Task 实现 String() 格式化方法',
        description: '在 Task 上定义 (t Task) Format() string 方法，返回 "#1 [x] 标题" 格式。'
      },
      {
        id: 'd3-e2',
        level: '进阶',
        title: '新增 Rename 修改标题方法与错误校验',
        description:
          '为 Manager 增加 Rename(id int, newTitle string) error，校验空标题与 ID 不存在。'
      },
      {
        id: 'd3-e3',
        level: '挑战',
        title: '实现 MemoryStorage 内存存储满足 Storage 接口',
        description: '编写 MemoryStorage 结构体实现 Load() 和 Save()，验证隐式接口实现。'
      }
    ]
  },
  {
    day: 4,
    id: 'day4',
    title: '第 4 天：JSON 与文件',
    shortTitle: 'JSON 与安全写文件',
    goal: '掌握 JSON Struct Tag、文件读取异常处理，以及临时文件 + Rename 原子持久化',
    estimatedHours: '2.5～3.0 小时',
    keywords: ['Struct Tag', 'encoding/json', 'os.ErrNotExist', '临时文件 .tmp', 'os.Rename'],
    deliverable: '新增 task/file_storage.go 实现 FileStorage，支持 tasks.json 自动加载与安全落盘',
    docFile: 'Day4-JSON与文件.md',
    expectedRunOutput: `当前共有 2 条任务（已持久化至 tasks.json）：
#1 [x] 学习 encoding/json 编解码
#2 [ ] 掌握文件安全写入与原子替换`,
    checklist: [
      { id: 'd4-c1', text: '理解为什么结构体字段必须首字母大写才能被 encoding/json 序列化' },
      {
        id: 'd4-c2',
        text: '区分首次启动文件不存在（返回空切片）与 JSON 内容损坏（返回错误拒绝覆盖）'
      },
      {
        id: 'd4-c3',
        text: '理解为什么写文件要先写 .tmp、执行 Sync() 与 Close() 检查错误后再 Rename'
      },
      {
        id: 'd4-c4',
        text: '执行命令新增任务后，沙盒目录下生成格式良好的 tasks.json 且重启数据不丢'
      }
    ],
    exercises: [
      {
        id: 'd4-e1',
        level: '基础',
        title: '为 Task 增加 CreatedAt 字段与 omitempty 标签',
        description: '练习 json:"created_at,omitempty" 标签在字段为空与非空时的 JSON 输出差异。'
      },
      {
        id: 'd4-e2',
        level: '进阶',
        title: '编写损坏 JSON 恢复或备份函数',
        description: '当检测到 JSON 解析失败时，打印清晰错误提示而不是静默清空文件。'
      },
      {
        id: 'd4-e3',
        level: '挑战',
        title: '实现 ExportDoneTasks 导出已完成任务到独立文件',
        description: '筛选所有 Done == true 的任务并格式化写入 done_tasks.json。'
      }
    ]
  },
  {
    day: 5,
    id: 'day5',
    title: '第 5 天：HTTP 服务',
    shortTitle: 'HTTP JSON API 服务',
    goal: '使用标准库 net/http（Go 1.22+ 增强路由）实现 REST 风格任务管理 API 与状态码规范',
    estimatedHours: '2.5～3.0 小时',
    keywords: ['net/http', 'ServeMux 路由', 'r.PathValue', 'JSON 请求解析', 'HTTP 状态码'],
    deliverable: '新增 server/server.go，实现 GET/POST/PATCH/DELETE 四个 HTTP JSON 接口',
    docFile: 'Day5-HTTP服务.md',
    expectedRunOutput: `TaskMgr HTTP 服务已启动，监听地址 http://localhost:8080 (数据文件: tasks.json)
[提示] 可直接在右侧「🌐 HTTP 接口调试」面板一键发送 GET / POST / PATCH / DELETE 请求验证！`,
    checklist: [
      {
        id: 'd5-c1',
        text: '理解 http.ResponseWriter（写响应托盘）与 *http.Request（读请求菜单）的职责'
      },
      {
        id: 'd5-c2',
        text: '掌握 Go 1.22+ 的 "PATCH /tasks/{id}/done" 路由写法与 r.PathValue("id") 读取'
      },
      {
        id: 'd5-c3',
        text: '理解为什么必须先设置 Header、再调 w.WriteHeader(status)、最后写响应体'
      },
      {
        id: 'd5-c4',
        text: '通过 HTTP 调试器验证新增(201)、查询(200)、空标题报错(400)与不存在报错(404)'
      }
    ],
    exercises: [
      {
        id: 'd5-e1',
        level: '基础',
        title: '新增 GET /health 健康检查接口',
        description: '在 registerRoutes 中注册 GET /health，返回 200 OK 与 {"status":"ok"}。'
      },
      {
        id: 'd5-e2',
        level: '进阶',
        title: '新增 GET /tasks/{id} 查询单条任务详情接口',
        description: '解析路径参数 id，存在时返回 200 OK，不存在时返回 404 Not Found。'
      },
      {
        id: 'd5-e3',
        level: '挑战',
        title: '限制请求体大小防止恶意大 JSON 攻击',
        description: '使用 http.MaxBytesReader 限制 POST /tasks 请求体不超过 4KB。'
      }
    ]
  },
  {
    day: 6,
    id: 'day6',
    title: '第 6 天：测试与并发基础',
    shortTitle: '单元测试与并发安全',
    goal: '掌握 testing 与 httptest，理解 Goroutine、Channel 与 sync.Mutex，修复 HTTP 并发数据竞争',
    estimatedHours: '2.5～3.0 小时',
    keywords: ['sync.Mutex', 'Goroutine', 'Channel', 'testing', 'httptest', 'go test -race'],
    deliverable: '为 Manager 增加互斥锁与保存失败回滚，编写 task_test.go 与 server_test.go',
    docFile: 'Day6-测试与并发基础.md',
    expectedRunOutput: `=== RUN   TestManagerCRUDAndValidation
--- PASS: TestManagerCRUDAndValidation (0.00s)
=== RUN   TestFileStoragePersistenceAndCorruption
--- PASS: TestFileStoragePersistenceAndCorruption (0.01s)
=== RUN   TestManagerConcurrentAccess
--- PASS: TestManagerConcurrentAccess (0.02s)
PASS
coverage: 86.4% of statements
ok  	example.com/taskmgr/task	0.035s
=== RUN   TestTaskServerEndToEnd
--- PASS: TestTaskServerEndToEnd (0.00s)
=== RUN   TestTaskServerConcurrentRequests
--- PASS: TestTaskServerConcurrentRequests (0.01s)
PASS
coverage: 84.1% of statements
ok  	example.com/taskmgr/server	0.024s`,
    checklist: [
      {
        id: 'd6-c1',
        text: '能清楚说明为什么 HTTP 服务的每个请求在独立 Goroutine 中运行会导致数据竞争'
      },
      {
        id: 'd6-c2',
        text: '理解为什么 List() 必须在持有锁时 copy 一份切片副本返回，而不能直接返回 m.tasks'
      },
      {
        id: 'd6-c3',
        text: '理解当文件 Save 失败时，为什么要保持或回滚内存状态以保证内存与磁盘一致'
      },
      {
        id: 'd6-c4',
        text: '运行 go test -v -cover ./... 全部 PASS，并理解 go test -race 的作用与 CGO 限制'
      }
    ],
    exercises: [
      {
        id: 'd6-e1',
        level: '基础',
        title: '为空标题与非法 ID 编写表格驱动测试（Table-Driven Test）',
        description: '使用 []struct{ name string; input string; wantErr error } 组织多组测试输入。'
      },
      {
        id: 'd6-e2',
        level: '进阶',
        title: '使用 Channel 实现并发任务结果汇总小示例',
        description: '开启 3 个 Goroutine 模拟耗时计算，通过带缓冲 Channel 收集结果。'
      },
      {
        id: 'd6-e3',
        level: '挑战',
        title: '编写 Mock FailingStorage 测试保存失败时的内存回滚',
        description:
          '实现一个故意在 Save 时返回错误的 Storage，验证 Complete 失败后 Done 状态已回滚。'
      }
    ]
  },
  {
    day: 7,
    id: 'day7',
    title: '第 7 天：整合与独立练习',
    shortTitle: '工程整合与结业实战',
    goal: '汇总完整项目，掌握 gofmt/go vet/go test 工程化验证与排错，独立实现按状态筛选功能',
    estimatedHours: '2.0～3.0 小时',
    keywords: ['gofmt', 'go vet', '故障排查', 'URL Query 筛选', '结业验收'],
    deliverable:
      '通过 6 项结业验收，独立为 GET /tasks?done=true|false 增加按状态筛选功能并补齐测试',
    docFile: 'Day7-整合与独立练习.md',
    expectedRunOutput: `[工程化体检通过]
1. gofmt -s -w .         -> 格式规范，无差异
2. go vet ./...          -> 静态检查通过，无锁拷贝或占位符隐患
3. go test -v ./...      -> 核心逻辑、文件恢复、HTTP 接口与并发测试全部 PASS
4. 结业任务验证          -> GET /tasks?done=true 与 GET /tasks?done=false 筛选正常！`,
    checklist: [
      {
        id: 'd7-c1',
        text: '完成结业验收 1~3：启动服务完成增删改查、重启后恢复数据、无效输入返回 400/404'
      },
      {
        id: 'd7-c2',
        text: '完成结业验收 4~5：运行核心测试并能解释测试覆盖的行为，能说明并发锁保护原因'
      },
      {
        id: 'd7-c3',
        text: '独立在 task.go 中实现 ListByStatus(done bool) 并在 server.go 中支持 ?done=true|false'
      },
      { id: 'd7-c4', text: '在 server_test.go 中为按状态筛选功能补充单元测试并运行通过' }
    ],
    exercises: [
      {
        id: 'd7-e1',
        level: '基础',
        title: '结业步骤 1：在 Manager 中新增 ListByStatus(done bool) 方法',
        description: '加锁遍历 m.tasks，筛选 t.Done == done 的任务放入新切片返回。'
      },
      {
        id: 'd7-e2',
        level: '进阶',
        title: '结业步骤 2：在 handleListTasks 中解析 ?done= 查询参数',
        description: '使用 r.URL.Query().Get("done") 支持 true、false，非法值返回 400 Bad Request。'
      },
      {
        id: 'd7-e3',
        level: '挑战',
        title: '结业步骤 3：编写 TestTaskServerFilterByDone 单元测试',
        description:
          '使用 httptest 验证 /tasks?done=true、/tasks?done=false 与 /tasks?done=invalid。'
      }
    ]
  }
]

function stripNavigationQuotes(raw: string): string {
  return raw
    .replace(/^> \[⬅️.*?\n\n/s, '')
    .replace(/\n---\n\n> \[⬅️.*$/s, '')
    .replace(/^> \[🏠.*?\n\n/s, '')
    .replace(/\n---\n\n> \[🏠.*$/s, '')
    .trim()
}

function extractCardAndTutorial(markdown: string): {
  cardMarkdown: string
  tutorialMarkdown: string
  answerCode: string
} {
  const cleaned = stripNavigationQuotes(markdown)
  let cardMarkdown = ''
  let rest = cleaned

  const cardMatch = cleaned.match(/\n(> ### 💡 本日大白话速懂卡片.*?)(?=\n### 1\. 学习目标)/s)
  if (cardMatch) {
    cardMarkdown = cardMatch[1]
      .split('\n')
      .map((line) => line.replace(/^> ?/, ''))
      .join('\n')
      .trim()
    rest = cleaned.replace(cardMatch[0], '\n')
  }

  let answerCode = ''
  const answerMatch = rest.match(
    /#### (?:第 \d 天练习参考答案|结业独立任务参考答案.*?)\n+(?:<details>\s*<summary>.*?<\/summary>\s*)?(```go\n.*?```|[\s\S]*?)(?:\n<\/details>)?$/s
  )
  if (answerMatch) {
    answerCode = answerMatch[1].replace(/<\/?details>|<summary>.*?<\/summary>/g, '').trim()
  }

  // Remove <details> HTML tags so AgentMarkdown renders cleanly without raw HTML tags
  const tutorialMarkdown = rest
    .replace(/<details>\s*<summary>(.*?)<\/summary>/g, '> **$1**')
    .replace(/<\/details>/g, '')
    .replace(/<\/?b>/g, '**')
    .trim()

  return { cardMarkdown, tutorialMarkdown, answerCode }
}

export async function readGoDayDetail(docsRoot: string, dayNumber: number): Promise<GoDayDetail> {
  const meta = GO_DAYS_META.find((item) => item.day === dayNumber) || GO_DAYS_META[0]!
  const filePath = path.join(docsRoot, 'docs', meta.docFile)
  let raw = ''
  try {
    raw = await fs.readFile(filePath, 'utf8')
  } catch {
    const steps = meta.checklist.map((item) => `- ${item.text}`).join('\n')
    const exercises = meta.exercises
      .map((item) => `- **${item.title}**　${item.description}`)
      .join('\n')
    const files = GO_SANDBOX_SNAPSHOTS[meta.day === 7 ? 'day7-graduation' : `day${meta.day}`] || {}
    const answerCode = Object.entries(files)
      .filter(([name]) => name.endsWith('.go'))
      .map(([name, content]) => `#### ${name}\n\n\`\`\`go\n${content.trimEnd()}\n\`\`\``)
      .join('\n\n')
    return {
      ...meta,
      cardMarkdown: meta.goal,
      answerCode,
      tutorialMarkdown: `### 学习目标\n\n${meta.goal}\n\n### 练习步骤\n\n${steps}\n\n### 本日练习\n\n${exercises}\n\n### 交付成果\n\n${meta.deliverable}`
    }
  }
  const { cardMarkdown, tutorialMarkdown, answerCode } = extractCardAndTutorial(raw)
  return {
    ...meta,
    cardMarkdown,
    tutorialMarkdown,
    answerCode
  }
}

export async function readGoGuideAndCheatSheet(
  docsRoot: string
): Promise<{ guideMarkdown: string; cheatSheetMarkdown: string }> {
  let guideMarkdown = ''
  let cheatSheetMarkdown = ''
  try {
    guideMarkdown = await fs.readFile(path.join(docsRoot, 'README.md'), 'utf8')
  } catch {
    guideMarkdown =
      '# 《7 天上手 Go》通俗图解导读\n\n按顺序学习七章，每天阅读目标、修改课程代码并完成检查清单。前四天练习命令行任务管理，后三天加入 HTTP 接口、测试和并发安全。'
  }
  try {
    const rawCheat = await fs.readFile(
      path.join(docsRoot, 'docs', '08-结业验收与语法速查表.md'),
      'utf8'
    )
    cheatSheetMarkdown = stripNavigationQuotes(rawCheat)
  } catch {
    cheatSheetMarkdown =
      '# Go 核心语法与常用命令速查表\n\n- `go run .` 编译并运行当前模块\n- `go test -v -cover ./...` 运行测试并显示覆盖率\n- `go test -race ./...` 检查数据竞争\n- `go vet ./...` 运行静态检查\n- `gofmt -s -w .` 格式化 Go 源码'
  }
  return { guideMarkdown, cheatSheetMarkdown }
}
