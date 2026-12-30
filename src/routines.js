// Starter routines a parent picks from in setup. Kept short on purpose:
// a short list that gets finished beats a long one that doesn't.
export const ROUTINES = [
  { id: 'morning', label: 'Before school', hint: 'Up, fed and out the door', icon: 'sun-horizon', tasks: [
    ['07:00', 'lightning', 'Get up and get dressed', ''],
    ['07:20', 'bowl-food', 'Breakfast', 'Eat and clear your plate'],
    ['07:40', 'tooth', 'Brush teeth', 'Two minutes'],
    ['07:50', 'backpack', 'Pack bag', 'Lunch, drink bottle, hat'],
    ['08:10', 'sneaker', 'Shoes on, ready to go', '']
  ] },
  { id: 'afternoon', label: 'After school', hint: 'Snack, homework, a job', icon: 'backpack', tasks: [
    ['15:30', 'hamburger', 'Snack and a rest', 'Bag away first'],
    ['16:00', 'books', 'Homework', 'Quiet focus time'],
    ['16:30', 'broom', 'One job at home', ''],
    ['17:00', 'lock-open', 'Free time', 'All done. This bit is yours']
  ] },
  { id: 'bedtime', label: 'Bedtime', hint: 'Wash, wind down, lights out', icon: 'moon-stars', tasks: [
    ['18:30', 'bathtub', 'Shower or bath', ''],
    ['18:50', 't-shirt', 'Pyjamas on', ''],
    ['19:00', 'tooth', 'Brush teeth', 'Two minutes'],
    ['19:10', 'book-open', 'Story or quiet time', 'No screens'],
    ['19:40', 'bed', 'Lights out', '']
  ] },
  { id: 'home', label: 'Learning at home', hint: 'Focus blocks with breaks', icon: 'books', tasks: [
    ['09:00', 'lightning', 'Wake up and get ready', 'Up, dressed, teeth brushed'],
    ['09:30', 'books', 'Focus time 1', 'Quiet work with a timer'],
    ['10:15', 'coffee', 'Brain break', '15 minutes. Snack and stretch, no screens'],
    ['10:30', 'pencil-line', 'Focus time 2', 'Finish up and pack away'],
    ['11:15', 'hamburger', 'Lunch', 'Eat and drink some water']
  ] }
];

// Which days a mission runs. Nothing set means every day.
export const DAY_CHOICES = [['all', 'Every day'], ['school', 'School days'], ['weekend', 'Weekends']];
export function runsOn(task, date) {
  const weekend = date.getDay() === 0 || date.getDay() === 6;
  if (task.days === 'school') return !weekend;
  if (task.days === 'weekend') return weekend;
  return true;
}
export const tasksOn = (tasks, date) => (tasks || []).filter((t) => runsOn(t, date));

// schoolDaysOnly marks the two school routines as Monday to Friday.
export function buildTasks(routineIds, makeId, schoolDaysOnly = false) {
  const school = (id) => schoolDaysOnly && (id === 'morning' || id === 'afternoon');
  return ROUTINES.filter((r) => routineIds.includes(r.id))
    .flatMap((r) => r.tasks.map(([time, emoji, title, desc]) => (
      { id: makeId(), time, emoji, title, desc, ...(school(r.id) ? { days: 'school' } : {}) })))
    .sort((a, b) => a.time.localeCompare(b.time));
}
