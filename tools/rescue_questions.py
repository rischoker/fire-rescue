# Agrega la parte temática "rescue" (inglés de emergencias) a cada nivel. Ejecutar una sola vez.
# Luego: python3 tools/build-questions.py
import os
base = os.path.join(os.path.dirname(__file__), '..', 'questions', 'src')

R = {
'A1': ('Rescue English · Home & places', 1.1, [
 "rescue | Help! There is a fire in the ___! I can see the oven. | kitchen | bathroom | garden | bedroom",
 "rescue | I'm on the third floor, ___ to the window. | next | under | between | on",
 "rescue | The firefighter goes ___ the ladder. | up | in | at | of",
 "rescue | Smoke is ___. You can't see well. | dark | happy | sweet | cold",
 "rescue | My cat is ___ the bed! | under | at | of | to",
 "rescue | Call the fire department! The number is nine ___ one. | one | won | on | once",
 "rescue | The fire is very ___. Don't touch it! | hot | cold | wet | quiet",
 "rescue | A firefighter wears a ___ on his head. | helmet | glove | boot | scarf",
 "rescue | We sleep in the ___. The fire is there too! | bedroom | kitchen | garage | hall",
 "rescue | \"Where ___ you?\" \"I'm in the living room!\" | are | is | am | be",
 "rescue | Water puts ___ the fire. | out | in | on | up",
 "rescue | The fire truck is ___. | red | blue | pink | purple",
 "rescue | \"Is anyone in the building?\" \"Yes, ___ is a man on the fourth floor.\" | there | here | they | their",
 "rescue | Don't use the ___! Use the stairs. | elevator | window | door | bed",
 "rescue | I can't ___ the door. It's very hot! | open | eat | read | sing",
 "rescue | The old woman lives on the ___ floor. It's the top floor. | fourth | four | forth | for",
 "rescue | \"Are you OK?\" \"No, I ___ breathe!\" | can't | don't | isn't | am not",
 "rescue | The firefighters are very ___. They help people. | brave | lazy | slow | sad",
]),
'A2': ('Rescue English · Emergencies', 1.1, [
 "rescue | SIGN: \"In case of fire, do not use the lift.\" What does it say? | Use the stairs if there is a fire. | The lift is broken today. | Firefighters use the lift. | Don't use the stairs.",
 "rescue | The smoke alarm ___ at 3 a.m. and woke everyone up. | went off | went out | went on | went away",
 "rescue | Stay ___ to the floor. The air is cleaner there. | close | near of | next | under",
 "rescue | The firefighters ___ the building when the roof fell. | were leaving | leave | are leaving | leaves",
 "rescue | \"Is anybody hurt?\" \"Yes, a man ___ his arm.\" | has broken | has break | have broken | is break",
 "rescue | The fire started ___ a candle fell on the curtains. | because | so | but | although",
 "rescue | You should ___ a wet towel under the door. | put | to put | putting | puts",
 "rescue | The building is ___ dangerous now. Don't go in! | too | enough | very much | such",
 "rescue | SIGN: \"Fire exit. Keep clear.\" What does it mean? | Don't put things in front of this door. | This door is always locked. | Clean this exit every day. | Only firefighters can use this door.",
 "rescue | The fire was ___ than last year's fire. | bigger | more big | biggest | the bigger",
 "rescue | The family ___ by a brave firefighter. | was rescued | rescued | was rescue | is rescuing",
 "rescue | \"Can you see the exit?\" \"No, there's ___ much smoke.\" | too | so | very | enough",
 "rescue | A firefighter carried the baby ___ the stairs. | down | under | through | across",
 "rescue | My neighbour ___ the fire department immediately. | called | call | calling | has call",
 "rescue | When we arrived, the fire ___ for two hours. | had been burning | burns | is burning | has burned",
 "rescue | Don't panic. Walk slowly ___ the emergency exit. | towards | along of | onto | until",
 "rescue | \"I'm scared!\" \"Don't worry. We're ___ to get you out.\" | going | go | goes | gone",
 "rescue | Firefighters use ___ to climb to high windows. | ladders | ladles | leaders | letters",
]),
'B1': ('Rescue English · Emergency situations', 1.15, [
 "rescue | MESSAGE: \"Fire on 3rd floor. Residents on 4th must stay in their flats and wait for help.\" What should people on the 4th floor do? | stay where they are until they are rescued | go down to the third floor | leave the building by the stairs | call their neighbours on the 3rd floor",
 "rescue | If the alarm ___, leave the building immediately. | goes off | will go off | went off | would go off",
 "rescue | The firefighters managed ___ everyone out before the roof collapsed. | to get | getting | get | got",
 "rescue | The fire ___ by an electrical fault in the kitchen. | was caused | caused | has caused | was causing",
 "rescue | She couldn't remember ___ she had turned off the cooker. | whether | that | what | which",
 "rescue | We ___ out of the window if the firefighters hadn't arrived. | would have jumped | would jump | will jump | had jumped",
 "rescue | The smoke made it difficult ___ the way out. | to find | finding | find | for find",
 "rescue | \"I can't get through to the emergency number!\" \"Keep ___. Don't give up.\" | trying | to try | try | tried",
 "rescue | By the time the fire engines arrived, the flames ___ the second floor. | had reached | reached | have reached | were reached",
 "rescue | A firefighter ___ the old man that help was on its way. | assured | ensured | insured | sured",
 "rescue | The residents were told to ___ their homes as quickly as possible. | evacuate | escape from of | empty out of | avoid",
 "rescue | Thick smoke ___ the corridor, so nobody could see anything. | filled | fulfilled | covered up of | crowded",
 "rescue | The fire spread ___ quickly that the neighbours couldn't stop it. | so | such | too | very",
 "rescue | \"Is there anyone still inside?\" asked the officer. The officer asked ___ inside. | if there was anyone still | is there anyone still | that anyone was still | there was anyone still if",
 "rescue | The building, ___ was built in 1920, had no smoke detectors. | which | who | where | what",
 "rescue | Firefighters ___ wear special suits to protect them from the heat. | have to | has to | must to | need",
 "rescue | Don't open a door if the handle feels hot — the fire could be ___ the other side. | on | at | in | by",
 "rescue | The rescue took ___ than expected because of the narrow street. | longer | more long | the longest | long",
]),
'B2': ('Rescue English · Incident reports', 1.2, [
 "rescue | The blaze is thought ___ in a ground-floor restaurant. | to have started | to start | having started | that it started",
 "rescue | Had the alarm been working, the residents ___ much earlier. | would have been warned | would be warned | had been warned | will have been warned",
 "rescue | Firefighters were praised for their courage, ___ the extreme heat. | despite | although | in spite | even though",
 "rescue | The building had to be ___ because of the risk of collapse. | evacuated | evaporated | vacated of | emptied out of",
 "rescue | It took six crews to bring the fire under ___. | control | command | power | order",
 "rescue | No sooner had the firefighters gone inside ___ part of the ceiling fell. | than | when | that | then",
 "rescue | Investigators are still trying to ___ out what caused the explosion. | figure | put | take | bring",
 "rescue | The elderly couple were ___ to hospital suffering from smoke inhalation. | taken | brought up | carried out | led on",
 "rescue | Residents were urged ___ their windows closed. | to keep | keeping | keep | that keep",
 "rescue | The fire ___ have been started deliberately — police are investigating. | may | must to | should | ought",
 "rescue | Not until the last resident was safe ___ the crew leave the building. | did | had | was | would",
 "rescue | The fire alarm was ___ by smoke from the third floor. | set off | set up | set out | set back",
 "rescue | Thanks to the quick ___ of a neighbour, nobody was seriously hurt. | thinking | thought | think | thoughtful",
 "rescue | The flats were ___ destroyed; only the walls were left standing. | completely | strongly | deeply | highly",
 "rescue | The officer in charge refused to ___ any risks with the crew's safety. | take | make | do | have",
 "rescue | Smoke ___ is the leading cause of death in house fires. | inhalation | inhaling | inhale | inhaled",
 "rescue | Firefighters had to ___ down the door to reach the trapped child. | break | brake | broke | broken",
 "rescue | The fire ___ through the roof within minutes, according to witnesses. | spread | spreaded | has spreaded | spreads out of",
]),
'C1': ('Rescue English · Crisis reporting', 1.25, [
 "rescue | Fire crews battled the ___ for over six hours before it was finally extinguished. | inferno | infernal | infirmary | infusion",
 "rescue | Little ___ the residents know that the building had failed its safety inspection. | did | had | were | would",
 "rescue | The tragedy has ___ calls for stricter building regulations. | prompted | promoted | promised | provoked off",
 "rescue | The collapse was attributed ___ years of neglect. | to | for | with | on",
 "rescue | Were it ___ for the firefighters' swift response, the death toll would have been far higher. | not | no | nothing | none",
 "rescue | Survivors described the scene as ___ chaos. | utter | total of | sheer of | outright of",
 "rescue | The fire service has come under ___ for its slow response time. | fire | attack of | scrutiny of | pressure on",
 "rescue | Crews had to ___ their way through thick smoke to reach the upper floors. | grope | grip | gripe | groan",
 "rescue | The building's cladding is believed to have ___ the spread of the flames. | accelerated | accentuated | accumulated | accommodated",
 "rescue | Residents were left ___ after the blaze destroyed their homes. | destitute | detached | deprived of | devoid",
 "rescue | So intense ___ the heat that the windows shattered. | was | were | had | did",
 "rescue | The chief officer warned that the structure was ___ the verge of collapse. | on | at | in | by",
 "rescue | An inquiry will be held to establish whether the tragedy could have been ___. | averted | avoided of | adverted | diverted from",
 "rescue | Neighbours ___ the alarm as soon as they smelt smoke. | raised | rose | arose | rised",
 "rescue | Firefighters worked ___ the clock to search the rubble for survivors. | round | over | along | about",
 "rescue | The blaze ___ out in the early hours of the morning. | broke | burst up | went | set",
 "rescue | Many residents were ___ unaware of the danger until it was too late. | blissfully | blistering | blessedly | bluntly",
 "rescue | Emergency services remain on ___ in case the fire reignites. | standby | stand-up | standpoint | standstill",
]),
}
G = {
'A1': ["rescue | Write the word: Firefighters use water to put ___ the fire. | out",
       "rescue | Write the room: You cook in the ___. | kitchen",
       "rescue | Write the number word: The fire is on floor 3. It's the ___ floor. | third"],
'A2': ["rescue | Write ONE word: The smoke alarm went ___ in the night. | off",
       "rescue | Write the past: The firefighter ___ (carry) the child to safety. | carried",
       "rescue | Write ONE word: Don't use the lift. Use the ___. | stairs"],
'B1': ["rescue | Write ONE word: The fire was ___ by a cigarette. (passive) | caused",
       "rescue | Write ONE word: If you hear the alarm, leave the building ___ once. | at",
       "rescue | Write the verb: Residents were told to ___ (leave everyone out) the building — 8 letters. | evacuate"],
'B2': ["rescue | Word formation (SAFE): Firefighters put the residents' ___ first. | safety",
       "rescue | Write ONE word: The alarm was set ___ by the smoke. | off",
       "rescue | Word formation (EXPLODE): The ___ shook the whole street. | explosion"],
'C1': ["rescue | Word formation (EVACUATE): The ___ of the tower took two hours. | evacuation",
       "rescue | Write ONE word: Were it not ___ the crew, many would have died. | for",
       "rescue | Word formation (FLAME): Firefighters cleared away the ___ material. | flammable / inflammable"],
}
for lv, (name, m, qs) in R.items():
    f = os.path.join(base, lv + '.txt')
    lines = open(f, encoding='utf8').read().split('\n')
    if any(l.startswith('rescue |') for l in lines):
        print(lv, 'ya tiene rescue'); continue
    out = []
    for l in lines:
        if l.startswith('#QUESTIONS'):
            out.append(f'rescue | {name} | {m}')
        if l.startswith('#GOLDEN'):
            out += ['# --- Fire Rescue: preguntas temáticas ---'] + qs
            out.append(l)
            out += G[lv]
            continue
        out.append(l)
    open(f, 'w', encoding='utf8').write('\n'.join(out))
    print(lv, 'ok', len(qs), 'normales +', len(G[lv]), 'doradas')
