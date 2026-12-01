// The starting program (Push, Pull, Legs) and where exercise photos come from.
// Photos and the exercise library are from free-exercise-db (public domain).

const LOCAL = ['Bodyweight_Squat', 'Leg_Press', 'Barbell_Squat', 'Leg_Extensions', 'Lying_Leg_Curls', 'Bodyweight_Walking_Lunge', 'Standing_Calf_Raises', 'Seated_Calf_Raise', 'Cable_Crunch', 'Barbell_Incline_Bench_Press_-_Medium_Grip', 'Machine_Bench_Press', 'Incline_Dumbbell_Flyes', 'Cable_Crossover', 'Low_Cable_Crossover', 'Dumbbell_Shoulder_Press', 'Side_Lateral_Raise', 'Triceps_Pushdown_-_Rope_Attachment', 'Cable_Rope_Overhead_Triceps_Extension', 'Arm_Circles', 'Wide-Grip_Lat_Pulldown', 'Bent_Over_Barbell_Row', 'Underhand_Cable_Pulldowns', 'One-Arm_Dumbbell_Row', 'Straight-Arm_Pulldown', 'Middle_Back_Shrug', 'Dumbbell_Bicep_Curl', 'Hammer_Curls'];
export const LOCAL_IMAGES = new Set(LOCAL);
const REMOTE = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';

// k = 0 for the start position, 1 for the finish position.
export function imgUrl(lib, k) {
  if (!lib) return null;
  return LOCAL_IMAGES.has(lib) ? '/img/ex/' + lib + '/' + k + '.jpg' : REMOTE + lib + '/' + k + '.jpg';
}
export function localImageList() {
  const out = [];
  for (const id of LOCAL) out.push('/img/ex/' + id + '/0.jpg', '/img/ex/' + id + '/1.jpg');
  return out;
}

export const DEFAULT_SETTINGS = {
  bar: 20,
  plates: { 25: true, 20: true, 15: true, 10: true, 5: true, 2.5: true, 1.25: true },
  autoRest: true, awake: true, buzz: true, sound: true
};

// Sensible defaults for an exercise added from the library.
export function defaultsFor(kind) {
  const step = kind === 'barbell' ? 2.5 : kind === 'dumbbell' ? 2 : kind === 'machine' ? 5 : kind === 'cable' ? 2.5 : 0;
  return { sets: 3, lo: 8, hi: 12, rest: 90, step };
}

function ex(key, name, lib, kind, grp, sets, lo, hi, rest, step, cues, extra) {
  return Object.assign({ key, name, lib, kind, grp, sets, lo, hi, rest, step, cues }, extra || {});
}

export function defaultProgram() {
  return {
    days: [
      {
        id: 'push', name: 'Push', color: 'red', expected: 13,
        exercises: [
          ex('incbench', 'Incline bench press', 'Barbell_Incline_Bench_Press_-_Medium_Grip', 'barbell', 'Chest', 4, 6, 8, 150, 2.5, [
            'Set the bench to about 30 degrees, grip a little wider than shoulder-width and unrack.',
            'Lower the bar to your upper chest with your elbows at roughly 45 degrees.',
            'Press up and slightly back until your arms are straight.']),
          ex('machpress', 'Machine chest press', 'Machine_Bench_Press', 'machine', 'Chest', 3, 8, 10, 120, 5, [
            'Set the seat so the handles line up with your mid-chest.',
            'Press forward until your arms are almost straight, keeping your shoulders back.',
            'Return slowly until you feel a stretch across your chest.']),
          ex('incfly', 'Dumbbell incline fly', 'Incline_Dumbbell_Flyes', 'dumbbell', 'Chest', 3, 10, 12, 90, 2, [
            'Lie on an incline bench with the dumbbells above your chest, palms facing each other.',
            'Open your arms wide with a soft bend in the elbows until your chest is stretched.',
            'Bring the dumbbells back together along the same arc.']),
          ex('highcross', 'High cross over', 'Cable_Crossover', 'cable', 'Chest', 3, 12, 15, 75, 2.5, [
            'Set both pulleys high, take a handle in each hand and step forward into a split stance.',
            'Sweep your hands down and together in front of your hips.',
            'Let your arms open slowly until your chest is stretched.']),
          ex('lowcross', 'Low cross over', 'Low_Cable_Crossover', 'cable', 'Chest', 3, 12, 15, 75, 2.5, [
            'Set both pulleys low, take a handle in each hand and step forward.',
            'Scoop your hands up and together to chest height, palms up.',
            'Lower slowly along the same path.']),
          ex('dbpress', 'Dumbbell shoulder press', 'Dumbbell_Shoulder_Press', 'dumbbell', 'Shoulders', 4, 8, 10, 120, 2, [
            'Sit upright with the dumbbells at shoulder height, palms facing forward.',
            'Press straight up until your arms are extended, without arching your back.',
            'Lower under control to ear level.']),
          ex('latraise', 'Dumbbell lateral raises', 'Side_Lateral_Raise', 'dumbbell', 'Shoulders', 4, 12, 15, 60, 1, [
            'Stand with a dumbbell in each hand at your sides, elbows slightly bent.',
            'Raise your arms out to the sides until they reach shoulder height.',
            'Lower slowly. Avoid swinging your torso.']),
          ex('ropepush', 'Triceps rope extension', 'Triceps_Pushdown_-_Rope_Attachment', 'cable', 'Arms', 3, 10, 12, 75, 2.5, [
            'Hold the rope at a high pulley with your elbows pinned to your sides.',
            'Push down until your arms are straight, spreading the rope at the bottom.',
            'Let your forearms come back up to just above parallel.']),
          ex('ohtri', 'Overhead triceps extension', 'Cable_Rope_Overhead_Triceps_Extension', 'cable', 'Arms', 3, 10, 12, 75, 2.5, [
            'Face away from the pulley with the rope behind your head, elbows pointing forward.',
            'Extend your arms overhead until they are straight.',
            'Bend your elbows slowly to bring the rope back behind your head.'])
        ]
      },
      {
        id: 'pull', name: 'Pull', color: 'blue', expected: 12,
        exercises: [
          ex('warmup', 'Échauffement haut du corps', 'Arm_Circles', 'body', '', 1, 0, 0, 0, 0, [
            'Start with 3 to 5 minutes of easy cardio or rowing.',
            'Do 10 arm circles forward and 10 backward, making them bigger each time.',
            'Finish with band pull-aparts or a light set of pulldowns.'], { warm: true, note: 'Upper-body warm-up, about 5 minutes' }),
          ex('latpull', 'Lat pull down', 'Wide-Grip_Lat_Pulldown', 'cable', 'Back', 4, 8, 10, 120, 2.5, [
            'Grip the bar wider than your shoulders and lock your thighs under the pads.',
            'Pull the bar to your upper chest, driving your elbows down and back.',
            'Let the bar rise slowly until your arms are straight.']),
          ex('bbrow', 'Barbell rows', 'Bent_Over_Barbell_Row', 'barbell', 'Back', 4, 8, 10, 150, 2.5, [
            'Hinge at the hips with a flat back, the bar hanging at arm’s length.',
            'Pull the bar to your lower ribs, squeezing your shoulder blades together.',
            'Lower under control without rounding your back.']),
          ex('revpull', 'Reverse grip pull down', 'Underhand_Cable_Pulldowns', 'cable', 'Back', 3, 10, 12, 90, 2.5, [
            'Take a shoulder-width underhand grip and sit with your thighs under the pads.',
            'Pull the bar to your upper chest, keeping your elbows close to your body.',
            'Return slowly to a full stretch.']),
          ex('dbrow', 'Dumbbell rows', 'One-Arm_Dumbbell_Row', 'dumbbell', 'Back', 3, 8, 10, 90, 2, [
            'Place one knee and hand on a bench with your back flat, dumbbell in the other hand.',
            'Pull the dumbbell to your hip, keeping your elbow close.',
            'Lower until your arm is straight. Finish the set, then switch sides.']),
          ex('pullover', 'Lat pull over', 'Straight-Arm_Pulldown', 'cable', 'Back', 3, 12, 15, 75, 2.5, [
            'Stand facing a high pulley, arms straight, hands shoulder-width on the bar.',
            'Sweep the bar down to your thighs, keeping your arms straight.',
            'Let it rise slowly until you feel your lats stretch.']),
          ex('shrug', 'Traps mid back shrugs', 'Middle_Back_Shrug', 'dumbbell', 'Back', 3, 12, 15, 60, 2, [
            'Lie chest-down on an incline bench with a dumbbell in each hand, arms hanging.',
            'Squeeze your shoulder blades together without bending your elbows.',
            'Hold for a second, then let your shoulders spread apart again.']),
          ex('bicurl', 'Biceps dumbbell curls', 'Dumbbell_Bicep_Curl', 'dumbbell', 'Arms', 3, 10, 12, 75, 1, [
            'Stand with a dumbbell in each hand, palms facing forward, elbows at your sides.',
            'Curl both dumbbells up to your shoulders without moving your elbows.',
            'Lower slowly until your arms are straight.']),
          ex('hammer', 'Dumbbell hammer curls', 'Hammer_Curls', 'dumbbell', 'Arms', 3, 10, 12, 75, 1, [
            'Stand with a dumbbell in each hand, palms facing your body.',
            'Curl the dumbbells up, keeping your palms facing each other.',
            'Lower slowly to a full stretch.'])
        ]
      },
      {
        id: 'legs', name: 'Legs', color: 'yellow', expected: 9,
        exercises: [
          ex('warmlow', 'Échauffement bas du corps', 'Bodyweight_Squat', 'body', '', 1, 0, 0, 0, 0, [
            'Start with 3 to 5 minutes of easy cardio to raise your temperature.',
            'Do 10 to 15 slow bodyweight squats, sitting a little deeper each time.',
            'Finish with leg swings and ankle circles on each side.'], { warm: true, note: 'Lower-body warm-up, about 5 minutes' }),
          ex('legpress', 'Leg press', 'Leg_Press', 'machine', 'Legs', 4, 10, 12, 120, 5, [
            'Sit back with your feet shoulder-width on the platform and release the safeties.',
            'Lower until your knees reach about 90 degrees, keeping your lower back on the pad.',
            'Push through your whole foot and stop just short of locking your knees.']),
          ex('squat', 'Squat', 'Barbell_Squat', 'barbell', 'Legs', 4, 6, 8, 180, 2.5, [
            'Set the bar across your upper back, step out and stand with your feet about shoulder-width.',
            'Brace, then sit down and back until your thighs are at least parallel to the floor.',
            'Drive up through mid-foot, chest up, knees in line with your toes.']),
          ex('legext', 'Leg extension', 'Leg_Extensions', 'machine', 'Legs', 3, 12, 15, 0, 2.5, [
            'Adjust the pad so it rests just above your ankles, knees in line with the pivot.',
            'Straighten your legs fully and squeeze your quads for a moment.',
            'Lower under control without letting the stack touch down.'], { ssNext: true }),
          ex('legcurl', 'Lying curls hamstrings', 'Lying_Leg_Curls', 'machine', 'Legs', 3, 12, 15, 90, 2.5, [
            'Lie face down with the pad just above your heels and your hips pressed into the bench.',
            'Curl your heels toward your glutes as far as you can.',
            'Lower slowly until your legs are almost straight.']),
          ex('lunges', 'Walking lunges', 'Bodyweight_Walking_Lunge', 'dumbbell', 'Legs', 3, 16, 20, 90, 2, [
            'Stand tall, take a long step forward and lower your back knee toward the floor.',
            'Keep your front knee over your foot and your torso upright.',
            'Push through the front heel and step straight into the next lunge.'], { per: 'steps' }),
          ex('standcalf', 'Standing calves extension', 'Standing_Calf_Raises', 'machine', 'Legs', 4, 12, 15, 60, 5, [
            'Set your shoulders under the pads with the balls of your feet on the edge of the step.',
            'Rise as high as you can onto your toes and pause.',
            'Lower your heels below the step for a full stretch.']),
          ex('seatcalf', 'Seated calves extension', 'Seated_Calf_Raise', 'machine', 'Legs', 3, 15, 20, 60, 2.5, [
            'Sit with the pad on your lower thighs and the balls of your feet on the platform.',
            'Push up onto your toes and hold the top for a second.',
            'Lower slowly until your calves are fully stretched.']),
          ex('cablecrunch', 'Abs cable crunch', 'Cable_Crunch', 'cable', 'Abs', 3, 15, 20, 60, 2.5, [
            'Kneel facing the high pulley and hold the rope beside your head.',
            'Curl your ribs toward your hips, rounding your back. Your hips stay still.',
            'Return slowly until your abs are stretched, without letting the stack rest.'])
        ]
      }
    ]
  };
}
