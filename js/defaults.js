// Default program, built for: dumbbells, power cage + barbell, flat & incline bench,
// lying chest press machine, pull-up bar, treadmill.
// Everything here can be changed in the app (Settings → Workouts).

const DEFAULT_SETTINGS = {
  unit: 'kg',
  inc: { barbell: 2.5, dumbbell: 2, machine: 5, bodyweight: 2.5 },
  sound: true,
  vibrate: true,
  rotation: ['push', 'pull', 'legs', 'cardio'],
  weeklyGoal: 4, // the "oath": sessions per week
  lastBackup: null
};

const DEFAULT_EXERCISES = [
  // Chest
  { id: 'bb_bench', name: 'Barbell Bench Press', equip: 'barbell', muscle: 'Chest', tip: 'In the cage with safety bars set just below chest height.' },
  { id: 'bb_incline', name: 'Incline Barbell Press', equip: 'barbell', muscle: 'Chest' },
  { id: 'db_bench', name: 'Dumbbell Bench Press', equip: 'dumbbell', muscle: 'Chest' },
  { id: 'db_incline', name: 'Incline Dumbbell Press', equip: 'dumbbell', muscle: 'Chest', tip: 'Bench at 30–45°. Lower until you feel a stretch in the chest.' },
  { id: 'machine_press', name: 'Chest Press Machine', equip: 'machine', muscle: 'Chest', tip: 'Lying machine press. Push it close to failure because it is the safest place to do that.' },
  { id: 'db_fly', name: 'Dumbbell Fly', equip: 'dumbbell', muscle: 'Chest' },
  { id: 'pushup', name: 'Push-up', equip: 'bodyweight', muscle: 'Chest' },
  // Shoulders
  { id: 'bb_ohp', name: 'Standing Overhead Press', equip: 'barbell', muscle: 'Shoulders' },
  { id: 'db_shoulder', name: 'Seated Dumbbell Shoulder Press', equip: 'dumbbell', muscle: 'Shoulders', tip: 'Incline bench set almost upright.' },
  { id: 'db_lateral', name: 'Dumbbell Lateral Raise', equip: 'dumbbell', muscle: 'Shoulders', tip: 'Light weight, slow, raise to shoulder height.' },
  { id: 'rear_fly', name: 'Chest-Supported Rear Delt Fly', equip: 'dumbbell', muscle: 'Shoulders', tip: 'Lie chest-down on the incline bench.' },
  // Triceps
  { id: 'db_oh_tri', name: 'Overhead Dumbbell Triceps Extension', equip: 'dumbbell', muscle: 'Triceps', tip: 'One dumbbell held with both hands. Get a deep stretch behind the head.' },
  { id: 'db_skull', name: 'Dumbbell Skull Crusher', equip: 'dumbbell', muscle: 'Triceps' },
  { id: 'bench_dip', name: 'Bench Dip', equip: 'bodyweight', muscle: 'Triceps' },
  // Back
  { id: 'pullup', name: 'Pull-up', equip: 'bodyweight', muscle: 'Back', tip: 'Leave weight blank for bodyweight. Once you hit the top of the range, hold a dumbbell between your feet.' },
  { id: 'chinup', name: 'Chin-up', equip: 'bodyweight', muscle: 'Back' },
  { id: 'bb_row', name: 'Barbell Row', equip: 'barbell', muscle: 'Back', tip: 'Hinge to about 45°, pull the bar to your lower ribs.' },
  { id: 'db_row', name: 'One-Arm Dumbbell Row', equip: 'dumbbell', muscle: 'Back', tip: 'Reps are per arm.' },
  { id: 'cs_row', name: 'Chest-Supported Dumbbell Row', equip: 'dumbbell', muscle: 'Back', tip: 'Lie chest-down on the incline bench (about 30°) and row both dumbbells.' },
  { id: 'db_pullover', name: 'Dumbbell Pullover', equip: 'dumbbell', muscle: 'Back' },
  { id: 'bb_deadlift', name: 'Deadlift', equip: 'barbell', muscle: 'Back' },
  { id: 'db_shrug', name: 'Dumbbell Shrug', equip: 'dumbbell', muscle: 'Traps' },
  // Biceps
  { id: 'db_curl', name: 'Dumbbell Curl', equip: 'dumbbell', muscle: 'Biceps' },
  { id: 'hammer', name: 'Hammer Curl', equip: 'dumbbell', muscle: 'Biceps' },
  { id: 'incline_curl', name: 'Incline Dumbbell Curl', equip: 'dumbbell', muscle: 'Biceps', tip: 'Lie back on the incline bench, arms hanging. Gives a big stretch.' },
  { id: 'bb_curl', name: 'Barbell Curl', equip: 'barbell', muscle: 'Biceps' },
  // Legs
  { id: 'bb_squat', name: 'Barbell Back Squat', equip: 'barbell', muscle: 'Quads', tip: 'In the cage with safeties set just below your bottom position.' },
  { id: 'goblet', name: 'Goblet Squat', equip: 'dumbbell', muscle: 'Quads' },
  { id: 'bss', name: 'Bulgarian Split Squat', equip: 'dumbbell', muscle: 'Quads', tip: 'Back foot on the bench. Reps are per leg.' },
  { id: 'db_lunge', name: 'Dumbbell Walking Lunge', equip: 'dumbbell', muscle: 'Quads' },
  { id: 'db_stepup', name: 'Dumbbell Step-up', equip: 'dumbbell', muscle: 'Quads' },
  { id: 'bb_rdl', name: 'Romanian Deadlift', equip: 'barbell', muscle: 'Hamstrings', tip: 'Push your hips back with soft knees and keep the bar close to your legs. Stop when you feel a strong hamstring stretch.' },
  { id: 'db_rdl', name: 'Dumbbell Romanian Deadlift', equip: 'dumbbell', muscle: 'Hamstrings' },
  { id: 'hip_thrust', name: 'Barbell Hip Thrust', equip: 'barbell', muscle: 'Glutes', tip: 'Upper back on the bench.' },
  { id: 'db_calf', name: 'Single-Leg Dumbbell Calf Raise', equip: 'dumbbell', muscle: 'Calves', tip: 'Stand on a plate for a full stretch. Pause at the bottom. Reps are per leg.' },
  // Abs
  { id: 'knee_raise', name: 'Hanging Knee Raise', equip: 'bodyweight', muscle: 'Abs', tip: 'On the pull-up bar. Slow, no swinging.' }
];

const DEFAULT_ROUTINES = [
  {
    id: 'push', name: 'Push', type: 'strength', subtitle: 'Chest · Shoulders · Triceps',
    items: [
      { exId: 'bb_bench', sets: 3, repMin: 6, repMax: 10, rest: 150 },
      { exId: 'db_incline', sets: 3, repMin: 8, repMax: 12, rest: 120 },
      { exId: 'machine_press', sets: 2, repMin: 10, repMax: 15, rest: 90 },
      { exId: 'db_shoulder', sets: 3, repMin: 8, repMax: 12, rest: 90 },
      { exId: 'db_lateral', sets: 3, repMin: 12, repMax: 20, rest: 60 },
      { exId: 'db_oh_tri', sets: 3, repMin: 10, repMax: 15, rest: 60 }
    ]
  },
  {
    id: 'pull', name: 'Pull', type: 'strength', subtitle: 'Back · Rear delts · Biceps',
    items: [
      { exId: 'pullup', sets: 3, repMin: 5, repMax: 10, rest: 150 },
      { exId: 'bb_row', sets: 3, repMin: 6, repMax: 10, rest: 120 },
      { exId: 'cs_row', sets: 3, repMin: 10, repMax: 12, rest: 90 },
      { exId: 'rear_fly', sets: 3, repMin: 12, repMax: 20, rest: 60 },
      { exId: 'incline_curl', sets: 3, repMin: 10, repMax: 15, rest: 60 },
      { exId: 'hammer', sets: 2, repMin: 10, repMax: 12, rest: 60 }
    ]
  },
  {
    id: 'legs', name: 'Legs', type: 'strength', subtitle: 'Quads · Hamstrings · Calves · Abs',
    items: [
      { exId: 'bb_squat', sets: 3, repMin: 6, repMax: 10, rest: 180 },
      { exId: 'bb_rdl', sets: 3, repMin: 8, repMax: 12, rest: 150 },
      { exId: 'bss', sets: 3, repMin: 8, repMax: 12, rest: 90 },
      { exId: 'db_calf', sets: 3, repMin: 12, repMax: 20, rest: 60 },
      { exId: 'knee_raise', sets: 3, repMin: 10, repMax: 15, rest: 60 }
    ]
  },
  {
    id: 'cardio', name: 'Treadmill', type: 'cardio', subtitle: 'Incline walk · fat loss',
    cardio: { minutes: 30, speed: 5, incline: 10 }
  }
];
