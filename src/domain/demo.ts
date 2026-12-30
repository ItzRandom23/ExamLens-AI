import { allocatePlan, analyze, backtest, type MockSection } from "./engine";
import type { MockInput, Paper, Question, Topic, WorkspaceInput } from "./schema";

export const demoWorkspace = {
  id: "demo-operating-systems",
  name: "Operating Systems",
  subject: "Operating Systems",
  institution: "Sample University",
  programme: "B.Tech Computer Science",
  semester: "Semester 4",
  code: "CS204",
  examType: "University exam",
  date: "2027-01-14",
  minutes: 90,
  marks: 60,
  duration: 150,
} satisfies WorkspaceInput & { id: string };

export const demoTopics: Topic[] = [
  { id: "cpu-scheduling", title: "CPU Scheduling", unit: "Processes & Scheduling", weight: 22, status: "current", subtopics: ["Round robin", "Priority scheduling", "Turnaround time"] },
  { id: "deadlocks", title: "Deadlocks", unit: "Concurrency & Deadlocks", weight: 20, status: "current", subtopics: ["Coffman conditions", "Banker’s algorithm", "Detection and recovery"] },
  { id: "virtual-memory", title: "Virtual Memory", unit: "Memory Management", weight: 17, status: "current", subtopics: ["Demand paging", "Page replacement", "Working set"] },
  { id: "synchronization", title: "Process Synchronization", unit: "Concurrency & Deadlocks", weight: 15, status: "current", subtopics: ["Semaphores", "Critical sections", "Bounded buffers"] },
  { id: "memory-allocation", title: "Memory Allocation", unit: "Memory Management", weight: 9, status: "current", subtopics: ["Address translation", "Paging", "Fragmentation"] },
  { id: "file-systems", title: "File Systems", unit: "Storage & I/O", weight: 7, status: "current", subtopics: ["Allocation schemes", "Inodes", "Journaling"] },
  { id: "disk-scheduling", title: "Disk Scheduling", unit: "Storage & I/O", weight: 5, status: "current", subtopics: ["SSTF", "SCAN", "C-SCAN"] },
  { id: "process-states", title: "Process States & Threads", unit: "Processes & Scheduling", weight: 3, status: "current", subtopics: ["Context switches", "Thread models"] },
  { id: "containers", title: "Container Isolation", unit: "Systems in Practice", weight: 2, status: "new", subtopics: ["Namespaces", "Control groups"] },
  { id: "batch-systems", title: "Batch Systems", unit: "Systems in Practice", weight: null, status: "removed", subtopics: ["Spooling", "Job control"] },
];

type Seed = {
  topic: string;
  group: string;
  original: string;
  type?: Question["type"];
  also?: string;
  marks?: number | null;
  review?: boolean;
};

function makePaper(year: number, session: "May" | "December", marks: number, duration: number, shorts: Seed[], longs: Seed[]): Paper {
  const id = `os-${year}-${session.toLowerCase()}`;
  const shortMarks = marks === 80 ? 10 : 5;
  const longMarks = (marks - shortMarks * shorts.length) / 2;
  const questions = [...shorts, ...longs].map((entry, index): Question => {
    const isLong = index >= shorts.length;
    const questionMarks = entry.marks === undefined ? isLong ? longMarks : shortMarks : entry.marks;
    return {
      id: `${id}-${index + 1}`, number: String(index + 1), parentNumber: null,
      documentId: id, page: isLong ? 2 : 1,
      original: entry.original, text: entry.original,
      marks: questionMarks, section: isLong ? "Section B" : "Section A",
      type: entry.type ?? (isLong ? "Long answer" : "Short answer"),
      optionalGroup: isLong ? "B:answer-two" : null, required: isLong ? 2 : null,
      difficulty: isLong ? "advanced" : "intermediate",
      concept: entry.group,
      topicIds: entry.also ? [entry.topic, entry.also] : [entry.topic],
      groupId: entry.group.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      status: entry.review ? "review" : "approved",
    };
  });
  return { id, title: `${session} ${year} · Operating Systems`, year, session, marks, duration, questions,
    examType: demoWorkspace.examType, institution: demoWorkspace.institution, subject: demoWorkspace.subject,
    variant: "A", source: "Original synthetic paper for the ExamLens demonstration" };
}

export const demoPapers: Paper[] = [
  makePaper(2019, "December", 60, 150, [
    { topic: "batch-systems", group: "Batch spooling", original: "Explain how spooling keeps a slow printer from blocking a batch job.", type: "Explanation" },
    { topic: "deadlocks", group: "Coffman conditions", original: "State the four conditions necessary for a system to enter deadlock.", type: "Explanation" },
    { topic: "process-states", group: "Process state transitions", original: "Draw the ready, running and blocked states and label the transitions between them.", type: "Diagram-based question" },
    { topic: "file-systems", group: "File allocation methods", original: "Compare contiguous and linked file allocation for sequential access.", type: "Comparison" },
  ], [
    { topic: "cpu-scheduling", group: "Round robin trace", original: "Four jobs arrive together with CPU bursts of 3, 7, 4, and 5 ms. With a 2 ms quantum, draw the round-robin schedule and calculate mean waiting time.", type: "Numerical problem" },
    { topic: "synchronization", group: "Bounded buffer", original: "Design a counting-semaphore solution for a producer and a consumer sharing five buffer slots. Explain what prevents underflow." },
    { topic: "memory-allocation", group: "Paging and translation", original: "Trace virtual address translation with a 1 KiB page size and explain how a TLB changes the number of memory accesses.", type: "Explanation" },
  ]),
  makePaper(2020, "December", 60, 150, [
    { topic: "cpu-scheduling", group: "Preemption and fairness", original: "Distinguish preemptive from non-preemptive scheduling. Give a workload suited to each.", type: "Comparison" },
    { topic: "batch-systems", group: "Batch spooling", original: "What is spooling in a batch operating system? Use a print queue as an example.", type: "Definition" },
    { topic: "memory-allocation", group: "Fragmentation", original: "Define internal and external fragmentation and give one example of each.", type: "Definition" },
    { topic: "virtual-memory", group: "Demand paging", original: "What happens when a process reads from a valid virtual page that is not resident?", type: "Explanation" },
  ], [
    { topic: "deadlocks", group: "Banker’s algorithm", original: "A system has eight identical resources. Processes A, B, and C hold one, three, and two resources and may need at most four, five, and four. Find a safe sequence or show why none exists.", type: "Numerical problem" },
    { topic: "disk-scheduling", group: "Disk seek algorithms", original: "A disk head at cylinder 50 has pending requests at 16, 88, 46, 100, and 73. It is moving towards cylinder 0. Compare total head travel under SSTF and SCAN on cylinders 0–119.", type: "Numerical problem" },
    { topic: "process-states", group: "Thread models", original: "Compare user-level and kernel-level threads when a worker blocks on disk and when workers run on separate cores.", type: "Comparison" },
  ]),
  makePaper(2021, "May", 60, 150, [
    { topic: "deadlocks", group: "Coffman conditions", original: "Describe the Coffman conditions. For each condition, name a system policy that would prevent it.", type: "Explanation" },
    { topic: "synchronization", group: "Critical sections", original: "Explain mutual exclusion and bounded waiting using two threads updating a shared balance.", type: "Explanation" },
    { topic: "disk-scheduling", group: "Disk seek algorithms", original: "Compare SCAN and C-SCAN in terms of wait times for requests at the ends of a disk.", type: "Comparison" },
    { topic: "file-systems", group: "File metadata", original: "List information stored in an inode and explain where the filename is kept.", type: "Explanation" },
  ], [
    { topic: "cpu-scheduling", group: "Round robin trace", original: "Jobs P, Q, and R arrive at 0, 1, and 3 ms with bursts of 5, 2, and 4 ms. Simulate a round-robin scheduler with a 2 ms quantum and calculate turnaround times.", type: "Numerical problem" },
    { topic: "virtual-memory", group: "Page replacement traces", original: "With three empty frames, compare FIFO and LRU page faults on the reference stream 2, 1, 4, 2, 3, 1, 2, 4, 3.", type: "Numerical problem" },
    { topic: "memory-allocation", group: "Paging and translation", original: "Design the split between page number and offset for a 16-bit address space with 512-byte pages. Trace the translation of virtual address 0x0750.", type: "Numerical problem" },
  ]),
  makePaper(2022, "December", 80, 180, [
    { topic: "deadlocks", group: "Coffman conditions", original: "What must hold simultaneously for a deadlock to occur? Illustrate with a two-lock example.", type: "Explanation" },
    { topic: "cpu-scheduling", group: "CPU scheduling metrics", original: "Define response time, turnaround time and waiting time. Show when the first two differ.", type: "Definition" },
    { topic: "process-states", group: "Process state transitions", original: "Draw the process state changes caused by a read request followed by a completion interrupt.", type: "Diagram-based question" },
    { topic: "virtual-memory", group: "Demand paging", original: "Distinguish a recoverable page fault from invalid access. Describe the operating system’s response.", type: "Explanation" },
  ], [
    { topic: "synchronization", group: "Bounded buffer", original: "Write pseudocode for multiple producers and consumers that share a circular queue. Explain the initial semaphore values and the order of operations.", type: "Programming question" },
    { topic: "memory-allocation", also: "virtual-memory", group: "Paging and translation", original: "A machine uses 4 KiB pages and a TLB with a 90% hit rate. Explain the steps of address translation on hits, misses, and nonresident-page accesses." },
    { topic: "file-systems", group: "File allocation methods", original: "Choose an allocation scheme for a database file that grows unpredictably. Compare it with contiguous allocation under random access and deletion.", type: "Case study" },
  ]),
  makePaper(2024, "May", 70, 150, [
    { topic: "cpu-scheduling", group: "Preemption and fairness", original: "How can an aging policy prevent starvation under priority scheduling?", type: "Explanation" },
    { topic: "virtual-memory", group: "Demand paging", original: "List the actions the kernel takes after a not-present interrupt for an address within a mapped file.", type: "Explanation" },
    { topic: "synchronization", group: "Critical sections", original: "A thread increments a shared counter with a read, add, and store. Show a two-thread interleaving that loses an update." },
    { topic: "disk-scheduling", group: "Disk seek algorithms", original: "Explain the relationship between head movement and service latency for a rotating disk.", type: "Explanation" },
  ], [
    { topic: "deadlocks", group: "Banker’s algorithm", original: "There are ten identical resources. Processes A, B, and C hold two, two, and three resources and may need at most six, four, and seven. Determine whether the current allocation is safe.", type: "Numerical problem" },
    { topic: "cpu-scheduling", group: "Round robin trace", original: "Given bursts of 2, 8, 3, and 6 ms with all arrivals at time zero, compare mean turnaround for FCFS and round robin with a 3 ms quantum.", type: "Numerical problem" },
    { topic: "file-systems", group: "File system consistency", original: "A crash interrupts a file rename. Explain how journaling avoids a persistent directory inconsistency.", type: "Case study" },
  ]),
  makePaper(2025, "December", 60, 150, [
    { topic: "deadlocks", group: "Coffman conditions", original: "Name the resource-sharing conditions for deadlock and explain which condition resource ordering breaks.", type: "Explanation" },
    { topic: "file-systems", group: "File metadata", original: "Explain how a directory entry locates a file after the file has been renamed.", type: "Explanation" },
    { topic: "synchronization", group: "Critical sections", original: "Differentiate a spinlock and a sleeping mutex. State an appropriate use for each.", type: "Comparison" },
    { topic: "process-states", group: "Thread models", original: "Explain how a kernel thread differs from a user thread.", marks: null, review: true },
  ], [
    { topic: "virtual-memory", group: "Page replacement traces", original: "Find the number of faults under FIFO and LRU for the sequence 1, 3, 2, 4, 1, 2, 5, 1, 3, 2 when three frames begin empty.", type: "Numerical problem" },
    { topic: "cpu-scheduling", group: "Priority scheduling trace", original: "Three jobs arrive at times 0, 1, and 2 with bursts 7, 3, and 4 and priorities 4, 1, and 2. Trace preemptive priority scheduling where smaller numbers take precedence.", type: "Numerical problem" },
    { topic: "memory-allocation", group: "Fragmentation", original: "Consider free blocks of 100, 400, 200, and 500 KiB. Trace first-fit and best-fit placement for requests of 115, 375, and 205 KiB and compare the resulting fragmentation.", type: "Numerical problem" },
  ]),
];

// The fictional archived syllabus was published before the earliest test fold.
export const demoHistoricalTopics = demoTopics.filter(topic => topic.status !== "new").map(topic => ({
  ...topic, status: "current" as const,
  weight: topic.id === "batch-systems" ? 4 : topic.id === "cpu-scheduling" ? 20 : topic.weight,
}));

const guidance: Record<string, string> = {
  "cpu-scheduling": "Practise drawing time lines for both time-sliced and preemptive algorithms, then calculate waiting and turnaround time separately.",
  deadlocks: "Connect each deadlock condition to a mechanism that breaks it, and show your resource totals while testing a safe sequence.",
  "virtual-memory": "Keep frame contents and their replacement order visible while tracing page references.",
  synchronization: "Write the shared state and semaphore initial values before tracing interleavings.",
  "memory-allocation": "Sketch what each address field means before doing translation arithmetic.",
  "file-systems": "Use examples with different access patterns to explain why an allocation scheme fits a workload.",
  "disk-scheduling": "State the initial seek direction and whether the algorithm travels to an endpoint.",
  "process-states": "Use an I/O request and its completion to practise sketching process transitions.",
  containers: "The current synthetic syllabus adds this topic. Cover the roles of namespaces and control groups.",
};

const computed = analyze(demoPapers, demoTopics);
export const demoAnalysis = {
  ...computed,
  ranking: computed.ranking.map(topic => ({ ...topic, explanation: guidance[topic.id] ?? "" })),
};
export const demoBacktest = backtest(demoPapers, demoHistoricalTopics, 5, 2018);

export const demoMock: MockInput & { id: string; title: string; sections: MockSection[] } = {
  id: "demo-mock-1",
  title: "Operating Systems · Practice Paper 1",
  marks: 60,
  duration: 150,
  difficulty: "intermediate",
  sections: [
    {
      title: "Section A · Short answers", offered: 4, attempt: 4, marks: 5, type: "Short answer",
      questions: [
        { number: 1, type: "Short answer", topicId: "cpu-scheduling", text: "How can a longer time quantum reduce dispatch overhead while worsening interaction latency?" },
        { number: 2, type: "Short answer", topicId: "deadlocks", text: "Two transfers acquire account locks in reverse order. Suggest a lock-ordering discipline and identify the deadlock condition it prevents." },
        { number: 3, type: "Short answer", topicId: "virtual-memory", text: "Explain why a page fault on a clean file-backed page may require less work than a fault that replaces a dirty page." },
        { number: 4, type: "Short answer", topicId: "containers", text: "Explain one way a process namespace changes what a container can see, and one thing a memory control group limits." },
      ],
    },
    {
      title: "Section B · Applied problems", offered: 3, attempt: 2, marks: 20, type: "Numerical problem",
      questions: [
        { number: 5, type: "Numerical problem", topicId: "cpu-scheduling", text: "Tasks A, B, C and D arrive at 0, 2, 3 and 6 ms and need 7, 4, 6 and 2 ms of CPU time. With a quantum of 3 ms, draw the round-robin timeline and calculate the mean response time." },
        { number: 6, type: "Numerical problem", topicId: "virtual-memory", text: "With four initially empty frames, count the faults under FIFO and LRU for the stream 3, 2, 4, 3, 5, 1, 4, 2, 6, 3, 5. Show the frames after every request." },
        { number: 7, type: "Numerical problem", topicId: "deadlocks", text: "A system with 12 resource units has four processes holding 2, 3, 1 and 2 units. Their maximum claims are 7, 7, 4 and 6. Find a safe sequence, then decide whether the first process can immediately receive one more unit without making the state unsafe." },
      ],
    },
  ],
};

const guidanceByTitle = new Map(demoTopics.map(topic => [topic.title, guidance[topic.id]]));
export const demoPlan = allocatePlan(demoAnalysis.ranking, { days: 7, minutes: 90 }).map(task => ({
  ...task,
  guidance: guidanceByTitle.get(task.title),
}));
