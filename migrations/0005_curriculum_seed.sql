-- 0005: Beginner and Advanced programme content from the Subwares syllabus document.
-- Safe to re-run: every row has a fixed id and uses INSERT OR IGNORE; course text is only filled in where it is still empty.

UPDATE courses SET description='A four-week beginner programme that introduces basic electronics and programming fundamentals together. It builds understanding, vocabulary and confidence. Two sessions per week of two hours each (16 contact hours), plus 2 to 3 hours of self-practice a week.',outcomes='Identify common electronic components and explain their basic functions and applications.
Recognise common circuit symbols and interpret simple circuit diagrams.
Explain voltage, current and resistance, and perform basic Ohm''s law calculations.
Describe the purpose of series and parallel circuits and basic measurement tools.
Explain fundamental programming concepts: algorithms, variables, data types and operators.
Demonstrate conditional statements, loops and functions through short code examples.
Read, explain and make simple corrections to a short programme.',requirements='Basic computer use and simple arithmetic. No prior coding or electronics knowledge is required.
A laptop or access to a computer, a notebook and pen.
Access to the beginner programming environment chosen by your instructor.
Internet access if online resources or remote sessions are used.',delivery_info='Delivery: in person, online live or hybrid, depending on the intake. Recommended class size 5 to 15 students. Pass mark 50%. Completion earns the Beginner Certificate in Programming and Electronics Fundamentals.',pass_mark=50,prerequisite_course_id=NULL WHERE id='course-subwares-foundations' AND COALESCE(outcomes,'')='';
INSERT OR IGNORE INTO course_weeks(course_id,week,school_id,title,overview,conclusion) VALUES('course-subwares-foundations',1,'school-subwares','Introduction to Electronics and Programming','Introduce the meaning and scope of electronics, basic laboratory safety, common component families and the idea of programming. You learn what an algorithm and a flowchart represent.

Electronics: identify a resistor, capacitor, diode, LED, transistor, switch, battery, breadboard and common connecting wires.
Programming: explain what a programme is; algorithms, flowcharts, instructions and program sequence.','You can now name the main component families and explain an everyday algorithm. Next week: voltage, current, resistance and the building blocks of code.');
INSERT OR IGNORE INTO course_weeks(course_id,week,school_id,title,overview,conclusion) VALUES('course-subwares-foundations',2,'school-subwares','Electrical Quantities and Programming Building Blocks','Introduce voltage, current, resistance and Ohm''s law alongside variables, data types, operators and expressions.

Electronics: units and symbols; simple Ohm''s law examples; why component ratings matter.
Programming: variables, common data types, assignment, arithmetic operators and expressions.','You can explain the difference between voltage, current and resistance and spot variables in code. Next week: more components, circuit symbols and decisions in code.');
INSERT OR IGNORE INTO course_weeks(course_id,week,school_id,title,overview,conclusion) VALUES('course-subwares-foundations',3,'school-subwares','Components, Circuit Symbols and Decisions','Broaden component knowledge and introduce decision-making in programming.

Electronics: the purpose and common applications of resistors, capacitors, diodes, LEDs and transistors; their circuit symbols.
Programming: if/else statements, comparison operators and logical operators.','You can read the basic circuit symbols and trace a simple if/else. Next week: series and parallel circuits, loops and functions, and your portfolio.');
INSERT OR IGNORE INTO course_weeks(course_id,week,school_id,title,overview,conclusion) VALUES('course-subwares-foundations',4,'school-subwares','Basic Circuits and Reusable Code','Introduce series and parallel circuits, circuit diagrams and the multimeter, while consolidating loops, functions and basic debugging.

Electronics: compare series and parallel arrangements; identify circuit paths; safe multimeter use and simple continuity checks.
Programming: loops, functions, parameters or return values at an introductory level, and simple debugging.','Complete both assignments and the knowledge check, and keep your work together as a short portfolio. Successful students earn the Beginner Certificate.');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-f-w1-welcome','school-subwares','course-subwares-foundations','Welcome and how this programme works','Hello everyone, and welcome to the Subwares Solutions Programming and Electronics Foundations Beginner Programme!

The programme runs for four weeks with two sessions a week of two hours each. You will study basic electronics and programming fundamentals together. Bring a notebook and pen, and come ready to take part in component-identification activities and short programming exercises.

Each week has an overview, reading and viewing, guided learning, then work to complete. Your marks come from: Components identification and explanation (40%), Programming fundamentals demonstration (40%) and a Knowledge check (20%). The pass mark is 50%.

Questions? Contact info@subwares.com.','',0,1,1,'page');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-f-citation','school-subwares','course-subwares-foundations','Reading, citation and honesty rules','Use free and accessible resources where possible: open educational texts, official documentation and reputable instructional videos.

Acknowledge the sources you use in written explanations, diagrams, adapted code and project documentation. Use one citation style throughout (APA is recommended): author or organisation, title, link and access date where appropriate.

Code copied or adapted from an example must be identified in a code comment and cited in your work.

Any AI-assisted code, wiring suggestion or explanation must be declared. You must understand and be able to explain whatever you submit.

Plagiarism, or presenting another person''s work as your own, is not acceptable.','',1,1,1,'page');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-f-resources','school-subwares','course-subwares-foundations','Core resources','Lessons in Electric Circuits (All About Circuits): introductory electrical concepts.
SparkFun Learn: beginner electronics tutorials including voltage, current, resistance, components and multimeter use.
Python tutorial: if your instructor chooses Python for the code demonstrations.
Tinkercad Circuits: free virtual breadboard for early practice.','https://learn.sparkfun.com/',2,1,1,'link');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-f-w1-read','school-subwares','course-subwares-foundations','Week 1 reading and viewing','Read the SparkFun and Lessons in Electric Circuits introductions to components and safety. Watch a short video on what an algorithm is. Write down five new words you meet.','https://learn.sparkfun.com/',10,1,1,'reading');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-f-w1-guided','school-subwares','course-subwares-foundations','Week 1 guided learning and class activity','Class activity: match component names to pictures or physical samples and arrange simple instructions into a logical sequence.
Review: explain the purpose of selected components and describe a simple everyday algorithm.

Bring questions to class. Your tutor will explain, demonstrate and answer questions, then you practise.','',20,1,1,'page');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-f-w2-read','school-subwares','course-subwares-foundations','Week 2 reading and viewing','Read about voltage, current and resistance and the Ohm''s law triangle (V = I x R). Practise two calculations. Read about variables and data types in your chosen language.','https://www.allaboutcircuits.com/textbook/',10,1,2,'reading');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-f-w2-guided','school-subwares','course-subwares-foundations','Week 2 guided learning and class activity','Class activity: calculate a simple electrical value and write a short code example that stores and displays or calculates values.
Review: explain voltage, current and resistance, and identify the variables in a short code sample.

Bring questions to class. Your tutor will explain, demonstrate and answer questions, then you practise.','',20,1,2,'page');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-f-w3-read','school-subwares','course-subwares-foundations','Week 3 reading and viewing','Read about resistors, capacitors, diodes, LEDs and transistors and learn their symbols. Read about if/else and comparison operators with three small examples.','https://www.allaboutcircuits.com/textbook/',10,1,3,'reading');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-f-w3-guided','school-subwares','course-subwares-foundations','Week 3 guided learning and class activity','Class activity: identify components from samples or images and write a short programme that makes a decision based on a value.
Review: explain the role of each selected component and trace the outcome of a simple conditional statement.

Bring questions to class. Your tutor will explain, demonstrate and answer questions, then you practise.','',20,1,3,'page');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-f-w4-read','school-subwares','course-subwares-foundations','Week 4 reading and viewing','Read about series and parallel circuits and how to use a multimeter safely. Read about loops, functions and how to find mistakes in code (debugging).','https://learn.sparkfun.com/',10,1,4,'reading');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-f-w4-guided','school-subwares','course-subwares-foundations','Week 4 guided learning and class activity','Class activity: interpret a simple circuit diagram and explain a short programme containing a loop and a function.
Review: complete the beginner assignments and prepare a short portfolio of evidence.

Bring questions to class. Your tutor will explain, demonstrate and answer questions, then you practise.','',20,1,4,'page');
INSERT OR IGNORE INTO assignments(id,school_id,course_id,title,instructions,resource_url,rubric_json,max_score,weight,published,week) VALUES('asg-f-a1','school-subwares','course-subwares-foundations','Assignment 1: Electronic components identification and explanation','Identify a specified set of common electronic components using actual components, photographs or clear illustrations. For each item give: its name, its symbol where applicable, its basic function, and at least one common application.

Suggested components: resistor, capacitor, diode, LED, transistor, switch, battery or DC supply, fuse, breadboard and transformer.

Label or annotate the image or sample where possible. Explain in your own words; do not just copy definitions.

Submit a labelled component identification sheet or short illustrated report as PDF or Word. Suggested file name: Beginner_FullName_Components.pdf','','[{"criterion": "Correct identification", "points": 12, "description": "Components are named correctly and matched to the right images or physical samples."}, {"criterion": "Function and explanation", "points": 16, "description": "Functions are accurately explained in clear, original language."}, {"criterion": "Symbols and applications", "points": 8, "description": "Relevant symbols are shown and practical applications are identified."}, {"criterion": "Presentation and completeness", "points": 4, "description": "Work is organised, legible and complete."}]',40,40,1,4);
INSERT OR IGNORE INTO assignments(id,school_id,course_id,title,instructions,resource_url,rubric_json,max_score,weight,published,week) VALUES('asg-f-a2','school-subwares','course-subwares-foundations','Assignment 2: Programming fundamentals demonstration','Write short, simple code examples that show the programming ideas covered in the four weeks. The aim is to show understanding, not to build a big application.

Include: a variable and at least one suitable data type; an arithmetic expression using operators; an if/else decision; a loop that repeats a simple instruction; and a function that performs a small, clearly explained task.

For each example give a short explanation of what the code does and its expected output. Use the language your instructor stated before the intake and use it consistently.

Submit as PDF or Word. Suggested file name: Beginner_FullName_Programming.pdf','','[{"criterion": "Concept coverage", "points": 12, "description": "Examples demonstrate the required fundamentals."}, {"criterion": "Code correctness", "points": 12, "description": "Examples are syntactically sound and produce the expected result."}, {"criterion": "Explanation", "points": 12, "description": "You explain how each example works in your own words."}, {"criterion": "Presentation", "points": 4, "description": "Code is readable, organised and appropriately labelled."}]',40,40,1,4);
INSERT OR IGNORE INTO quizzes(id,school_id,course_id,week,title,instructions,time_limit_min,weight,max_attempts,published) VALUES('qz-f-kc','school-subwares','course-subwares-foundations',4,'Beginner knowledge check','Ten short questions on components, electrical quantities and programming basics. You have one attempt. Your tutor may add oral questions.',NULL,20,1,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-f-kc-1','qz-f-kc',0,'Which component is used to limit the flow of current in a circuit?','["Resistor", "Capacitor", "Diode", "Fuse holder"]',0,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-f-kc-2','qz-f-kc',1,'Which unit is used to measure electrical resistance?','["Volt", "Ampere", "Ohm", "Watt"]',2,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-f-kc-3','qz-f-kc',2,'A circuit has 10 V across a 5 ohm resistor. What current flows (Ohm''s law)?','["0.5 A", "2 A", "15 A", "50 A"]',1,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-f-kc-4','qz-f-kc',3,'What does an LED do when current flows through it in the correct direction?','["Stores charge", "Emits light", "Increases voltage", "Measures current"]',1,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-f-kc-5','qz-f-kc',4,'Which component normally lets current flow in only one direction?','["Resistor", "Switch", "Diode", "Breadboard"]',2,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-f-kc-6','qz-f-kc',5,'In a series circuit, the current through each component is:','["Different for each component", "The same", "Zero", "Always the smallest at the battery"]',1,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-f-kc-7','qz-f-kc',6,'What is an algorithm?','["A type of circuit", "A step-by-step set of instructions to solve a problem", "A kind of battery", "A programming error"]',1,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-f-kc-8','qz-f-kc',7,'Which of these is a variable assignment?','["total = 5 + 3", "if total > 5", "print(total)", "for i in range(3)"]',0,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-f-kc-9','qz-f-kc',8,'What does an if/else statement let a programme do?','["Repeat a task", "Make a decision", "Store a number", "Draw a circuit"]',1,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-f-kc-10','qz-f-kc',9,'Which tool is used to find faults such as a broken connection by checking continuity?','["Breadboard", "Multimeter", "Transformer", "Flowchart"]',1,1);
UPDATE courses SET description='A ten-week advanced practical programme in embedded systems and practical electronics. You build, programme, test and document working systems and finish with a capstone project. Two sessions per week of two hours each (40 contact hours), plus 2 to 3 hours of self-practice a week.',outcomes='Develop and upload embedded programmes to a microcontroller.
Interface microcontrollers with sensors, switches, displays and actuators.
Construct and test low-voltage electronic circuits safely.
Use transistors, diodes and suitable external supplies to control loads.
Apply UART, I2C and SPI in suitable hardware projects.
Integrate hardware and software, diagnose faults and document test results.
Plan, build, test, present and explain a functional capstone project.',requirements='Completion of the Beginner Programme, or a short entry assessment covering basic components, electrical quantities and programming fundamentals.
Laptop with charger and a free USB port. Arduino IDE or the selected environment. Tinkercad and/or Wokwi accounts.
Reliable internet or data for sessions and submissions. A phone or camera for photographs and short demonstration videos.
Access to an approved microcontroller kit and components; shared kits may be arranged.
Suggested starter kit: Arduino Uno or compatible board, USB cable, breadboard, 30+ male-to-male jumpers, 10-20 LEDs, resistors (220 ohm, 1 k, 10 k), 4 push buttons, 10 k potentiometer, LDR, LM35 or TMP36 temperature sensor, buzzer, small servo, 16x2 LCD, NPN transistor, protection diode and small DC motor, multimeter (shared is fine).',delivery_info='Delivery: in person, online live or hybrid. Recommended class size 5 to 15. Pass mark 50%. The Advanced Programme Certificate is awarded to students who pass the assessment and complete the capstone demonstration or an approved simulation.',pass_mark=50,prerequisite_course_id='course-subwares-foundations' WHERE id='course-subwares-embedded' AND COALESCE(outcomes,'')='';
INSERT OR IGNORE INTO course_weeks(course_id,week,school_id,title,overview,conclusion) VALUES('course-subwares-embedded',1,'school-subwares','Microcontrollers and Development Environment','Introduce microcontrollers, development boards, input/output pins, power considerations and the selected development environment.

Practical: Identify board features, connect the board safely, configure the IDE or simulator and run a simple test programme.
Submission: Setup evidence, an annotated board diagram and a short explanation.

Each week follows the same pattern: overview and safety notes, reading and datasheets, tutor demonstration and supervised practical work, assignment, feedback, and a conclusion.','Next: structured embedded C/C++ programming.');
INSERT OR IGNORE INTO course_weeks(course_id,week,school_id,title,overview,conclusion) VALUES('course-subwares-embedded',2,'school-subwares','Embedded C/C++ Programming','Apply programming fundamentals to embedded development: program structure, variables, conditions, loops and functions.

Practical: Write and upload a structured programme that controls an output.
Submission: Commented code, circuit or simulator evidence and an explanation.

Each week follows the same pattern: overview and safety notes, reading and datasheets, tutor demonstration and supervised practical work, assignment, feedback, and a conclusion.','Next: digital and analog electronics.');
INSERT OR IGNORE INTO course_weeks(course_id,week,school_id,title,overview,conclusion) VALUES('course-subwares-embedded',3,'school-subwares','Digital and Analog Electronics','Work with digital states, analog values, input/output pins and basic signal handling.

Practical: Read a digital input and an analog input, then use the values to control an output.
Submission: Code, circuit diagram and recorded readings.

Each week follows the same pattern: overview and safety notes, reading and datasheets, tutor demonstration and supervised practical work, assignment, feedback, and a conclusion.','Next: sensors and input systems.');
INSERT OR IGNORE INTO course_weeks(course_id,week,school_id,title,overview,conclusion) VALUES('course-subwares-embedded',4,'school-subwares','Sensors and Input Systems','Interface buttons and suitable light, temperature or other low-voltage sensors; interpret sensor readings.

Practical: Develop a sensor-based system such as an automatic night light.
Submission: Circuit evidence, code, readings and a brief test report.

Each week follows the same pattern: overview and safety notes, reading and datasheets, tutor demonstration and supervised practical work, assignment, feedback, and a conclusion.','Next: outputs and actuators.');
INSERT OR IGNORE INTO course_weeks(course_id,week,school_id,title,overview,conclusion) VALUES('course-subwares-embedded',5,'school-subwares','Output Devices and Actuators','Control buzzers, displays, servos and suitable motors, observing the electrical requirements of each device.

Practical: Create a system with at least one input and two outputs.
Submission: Circuit diagram, code and a demonstration or simulator link.

Each week follows the same pattern: overview and safety notes, reading and datasheets, tutor demonstration and supervised practical work, assignment, feedback, and a conclusion.','Next: transistors, diodes and power.');
INSERT OR IGNORE INTO course_weeks(course_id,week,school_id,title,overview,conclusion) VALUES('course-subwares-embedded',6,'school-subwares','Transistors, Diodes and Power Management','Understand why microcontroller pins cannot directly supply many loads; introduce transistor switching, protection diodes, external supplies and common ground.

Practical: Control a suitable low-voltage motor or load using a transistor and protection diode.
Submission: Labelled circuit, code and an explanation of the power arrangement.

Each week follows the same pattern: overview and safety notes, reading and datasheets, tutor demonstration and supervised practical work, assignment, feedback, and a conclusion.','Next: communication protocols.');
INSERT OR IGNORE INTO course_weeks(course_id,week,school_id,title,overview,conclusion) VALUES('course-subwares-embedded',7,'school-subwares','Communication Protocols','Introduce UART, I2C and SPI, their purposes and basic wiring or configuration requirements.

Practical: Establish communication with a suitable module or peripheral using one of the protocols.
Submission: Wiring diagram, code and evidence of successful communication.

Each week follows the same pattern: overview and safety notes, reading and datasheets, tutor demonstration and supervised practical work, assignment, feedback, and a conclusion.','Next: system integration and troubleshooting.');
INSERT OR IGNORE INTO course_weeks(course_id,week,school_id,title,overview,conclusion) VALUES('course-subwares-embedded',8,'school-subwares','System Integration and Troubleshooting','Combine inputs, processing and outputs; use a systematic approach to diagnosing power, wiring, component and software faults.

Practical: Integrate multiple subsystems and diagnose a deliberately introduced fault.
Submission: Capstone synopsis: a 1-2 page project proposal for tutor approval.

Each week follows the same pattern: overview and safety notes, reading and datasheets, tutor demonstration and supervised practical work, assignment, feedback, and a conclusion.','Wait for the tutor''s decision before you start building: Approved, Approved with changes, or Revise and resubmit.');
INSERT OR IGNORE INTO course_weeks(course_id,week,school_id,title,overview,conclusion) VALUES('course-subwares-embedded',9,'school-subwares','Capstone Project Development','Build and test the approved project with tutor support.

Practical: Prepare the circuit diagram, commented code, parts list, test evidence and presentation.
Submission: A progress update with a photograph or screenshot and a brief explanation.

Each week follows the same pattern: overview and safety notes, reading and datasheets, tutor demonstration and supervised practical work, assignment, feedback, and a conclusion.','Next: presentation and final assessment.');
INSERT OR IGNORE INTO course_weeks(course_id,week,school_id,title,overview,conclusion) VALUES('course-subwares-embedded',10,'school-subwares','Capstone Presentation and Final Assessment','Demonstrate the completed project, explain its operation and answer technical questions. Complete a final assessment covering the advanced programme.

Practical: Capstone: a working physical project or approved simulation, circuit diagram, commented code, documentation and presentation.
Submission: Final assessment: technical concepts, circuit interpretation, programming logic, safe practice and troubleshooting.

Each week follows the same pattern: overview and safety notes, reading and datasheets, tutor demonstration and supervised practical work, assignment, feedback, and a conclusion.','Well done. Your tutor will confirm your completion and certificate.');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-e-welcome','school-subwares','course-subwares-embedded','Welcome and how this programme works','Hello everyone, and welcome to the Subwares Solutions Embedded Systems and Practical Electronics Advanced Programme!

The ten-week programme has two sessions a week of two hours each. Please prepare your laptop, required software accounts and approved starter kit where applicable. The programme is practical and includes circuit construction, embedded programming, testing, troubleshooting and a capstone project.

Marks: progressive practical assignments 25%, technical quizzes 10%, capstone synopsis 5%, capstone project and presentation 40%, final assessment 20%. The pass mark is 50%.

Questions? Contact info@subwares.com. We look forward to learning, building and creating with you.','',0,1,1,'page');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-e-submit','school-subwares','course-subwares-embedded','How to submit, and the evidence we expect','Advanced practical assignments should include: a circuit diagram or clear photograph (components, connections and microcontroller pins visible and labelled); your complete code file with meaningful names and comments; result proof (serial output, measurements, video or a simulator link); a short technical explanation (what the system does, how it works, what was tested and what faults were corrected); and references for documentation, code or designs used or adapted.

Use a consistent file name, for example Advanced_Week03_FullName_AnalogInput.pdf. Deadlines and the approved submission channel are published by your instructor before the programme begins. Late-submission rules are applied consistently.

Code copied or adapted from an example must be marked in a comment and cited. AI-assisted code or explanations must be declared. You must be able to explain everything you submit.','',1,1,1,'page');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-e-labs','school-subwares','course-subwares-embedded','Virtual lab options','Tinkercad Circuits: beginner circuit concepts and selected Arduino simulations.
Wokwi: advanced Arduino and ESP32 simulation that runs your code in the browser.
Falstad Circuit Simulator: visualise current and voltage for basic electrical behaviour.
Arduino IDE: write, verify and upload programmes to compatible boards.

Simulation is excellent for early testing, but it cannot reproduce loose connections, damaged components, wrong physical wiring or electrical noise. Safe practice and physical testing remain essential where hardware is available.','https://docs.wokwi.com/',2,1,1,'link');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-e-ref','school-subwares','course-subwares-embedded','Arduino language reference','The official Arduino Language Reference and built-in examples are your main programming reference for this programme. Read the relevant functions for each week and cite them when you adapt an example.','https://docs.arduino.cc/language-reference/',3,1,1,'link');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-e-w1-read','school-subwares','course-subwares-embedded','Week 1 reading and documentation','Read the board''s datasheet overview and the Arduino getting-started guide: pins, power (5 V and 3.3 V), USB and reset.','https://learn.sparkfun.com/',10,1,1,'reading');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-e-w1-guided','school-subwares','course-subwares-embedded','Week 1 tutor demonstration and practical','Tutor demonstration, design discussion and supervised practical work.

Practical: Identify board features, connect the board safely, configure the IDE or simulator and run a simple test programme.

Safety: use low-voltage circuits only, check polarity before powering, never exceed a component''s rating, and ask before connecting anything to an external supply.','',20,1,1,'page');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-e-w2-read','school-subwares','course-subwares-embedded','Week 2 reading and documentation','Read the Arduino language reference for setup(), loop(), pinMode(), digitalWrite() and delay(). Review functions and structure.','https://docs.arduino.cc/language-reference/',10,1,2,'reading');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-e-w2-guided','school-subwares','course-subwares-embedded','Week 2 tutor demonstration and practical','Tutor demonstration, design discussion and supervised practical work.

Practical: Write and upload a structured programme that controls an output.

Safety: use low-voltage circuits only, check polarity before powering, never exceed a component''s rating, and ask before connecting anything to an external supply.','',20,1,2,'page');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-e-w3-read','school-subwares','course-subwares-embedded','Week 3 reading and documentation','Read about digitalRead(), analogRead() and the 10-bit ADC (values 0 to 1023). Review pull-up and pull-down resistors.','https://docs.arduino.cc/language-reference/',10,1,3,'reading');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-e-w3-guided','school-subwares','course-subwares-embedded','Week 3 tutor demonstration and practical','Tutor demonstration, design discussion and supervised practical work.

Practical: Read a digital input and an analog input, then use the values to control an output.

Safety: use low-voltage circuits only, check polarity before powering, never exceed a component''s rating, and ask before connecting anything to an external supply.','',20,1,3,'page');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-e-w4-read','school-subwares','course-subwares-embedded','Week 4 reading and documentation','Read the datasheets for your button, LDR and LM35 or TMP36. Learn how to convert a reading to volts and degrees.','https://learn.sparkfun.com/',10,1,4,'reading');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-e-w4-guided','school-subwares','course-subwares-embedded','Week 4 tutor demonstration and practical','Tutor demonstration, design discussion and supervised practical work.

Practical: Develop a sensor-based system such as an automatic night light.

Safety: use low-voltage circuits only, check polarity before powering, never exceed a component''s rating, and ask before connecting anything to an external supply.','',20,1,4,'page');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-e-w5-read','school-subwares','course-subwares-embedded','Week 5 reading and documentation','Read about buzzers, LCD wiring, servo control and motor current limits. Check each device''s voltage and current rating.','https://learn.sparkfun.com/',10,1,5,'reading');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-e-w5-guided','school-subwares','course-subwares-embedded','Week 5 tutor demonstration and practical','Tutor demonstration, design discussion and supervised practical work.

Practical: Create a system with at least one input and two outputs.

Safety: use low-voltage circuits only, check polarity before powering, never exceed a component''s rating, and ask before connecting anything to an external supply.','',20,1,5,'page');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-e-w6-read','school-subwares','course-subwares-embedded','Week 6 reading and documentation','Read about NPN transistor switching, flyback (protection) diodes, external supplies and why grounds must be shared.','https://learn.sparkfun.com/',10,1,6,'reading');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-e-w6-guided','school-subwares','course-subwares-embedded','Week 6 tutor demonstration and practical','Tutor demonstration, design discussion and supervised practical work.

Practical: Control a suitable low-voltage motor or load using a transistor and protection diode.

Safety: use low-voltage circuits only, check polarity before powering, never exceed a component''s rating, and ask before connecting anything to an external supply.','',20,1,6,'page');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-e-w7-read','school-subwares','course-subwares-embedded','Week 7 reading and documentation','Read the overview of UART, I2C and SPI: wires needed, speed, addressing and typical modules.','https://learn.sparkfun.com/',10,1,7,'reading');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-e-w7-guided','school-subwares','course-subwares-embedded','Week 7 tutor demonstration and practical','Tutor demonstration, design discussion and supervised practical work.

Practical: Establish communication with a suitable module or peripheral using one of the protocols.

Safety: use low-voltage circuits only, check polarity before powering, never exceed a component''s rating, and ask before connecting anything to an external supply.','',20,1,7,'page');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-e-w8-read','school-subwares','course-subwares-embedded','Week 8 reading and documentation','Read a short guide to systematic fault-finding: check power, then wiring, then components, then software. Read the synopsis guide on this page.','https://learn.sparkfun.com/',10,1,8,'reading');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-e-w8-guided','school-subwares','course-subwares-embedded','Week 8 tutor demonstration and practical','Tutor demonstration, design discussion and supervised practical work.

Practical: Integrate multiple subsystems and diagnose a deliberately introduced fault.

Safety: use low-voltage circuits only, check polarity before powering, never exceed a component''s rating, and ask before connecting anything to an external supply.','',20,1,8,'page');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-e-w9-read','school-subwares','course-subwares-embedded','Week 9 reading and documentation','Review your approved synopsis and tutor feedback. Re-read the datasheets for every part in your project.','https://learn.sparkfun.com/',10,1,9,'reading');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-e-w9-guided','school-subwares','course-subwares-embedded','Week 9 tutor demonstration and practical','Tutor demonstration, design discussion and supervised practical work.

Practical: Prepare the circuit diagram, commented code, parts list, test evidence and presentation.

Safety: use low-voltage circuits only, check polarity before powering, never exceed a component''s rating, and ask before connecting anything to an external supply.','',20,1,9,'page');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-e-w10-read','school-subwares','course-subwares-embedded','Week 10 reading and documentation','Revise all weeks. Prepare a five-minute presentation with up to two minutes of questions.','https://learn.sparkfun.com/',10,1,10,'reading');
INSERT OR IGNORE INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,week,kind) VALUES('les-e-w10-guided','school-subwares','course-subwares-embedded','Week 10 tutor demonstration and practical','Tutor demonstration, design discussion and supervised practical work.

Practical: Capstone: a working physical project or approved simulation, circuit diagram, commented code, documentation and presentation.

Safety: use low-voltage circuits only, check polarity before powering, never exceed a component''s rating, and ask before connecting anything to an external supply.','',20,1,10,'page');
INSERT OR IGNORE INTO assignments(id,school_id,course_id,title,instructions,resource_url,rubric_json,max_score,weight,published,week) VALUES('asg-e-w1','school-subwares','course-subwares-embedded','Week 1 practical: Microcontrollers and Development Environment','Practical: Identify board features, connect the board safely, configure the IDE or simulator and run a simple test programme.

Submit: Setup evidence, an annotated board diagram and a short explanation.

Include the five pieces of evidence in the rubric. File name example: Advanced_Week01_FullName_Microcontrollers.pdf','','[{"criterion": "Circuit diagram or photograph", "points": 25, "description": "Components, connections and microcontroller pins are visible and labelled."}, {"criterion": "Code file", "points": 25, "description": "Complete programme with meaningful names and comments where appropriate."}, {"criterion": "Result proof", "points": 20, "description": "Serial output, measurements, video or a simulator link showing the result."}, {"criterion": "Short technical explanation", "points": 20, "description": "What the system does, how it works, what was tested and what faults were corrected."}, {"criterion": "References", "points": 10, "description": "Sources for documentation, code or designs used or adapted."}]',100,3.5714,1,1);
INSERT OR IGNORE INTO assignments(id,school_id,course_id,title,instructions,resource_url,rubric_json,max_score,weight,published,week) VALUES('asg-e-w2','school-subwares','course-subwares-embedded','Week 2 practical: Embedded C/C++ Programming','Practical: Write and upload a structured programme that controls an output.

Submit: Commented code, circuit or simulator evidence and an explanation.

Include the five pieces of evidence in the rubric. File name example: Advanced_Week02_FullName_Embedded.pdf','','[{"criterion": "Circuit diagram or photograph", "points": 25, "description": "Components, connections and microcontroller pins are visible and labelled."}, {"criterion": "Code file", "points": 25, "description": "Complete programme with meaningful names and comments where appropriate."}, {"criterion": "Result proof", "points": 20, "description": "Serial output, measurements, video or a simulator link showing the result."}, {"criterion": "Short technical explanation", "points": 20, "description": "What the system does, how it works, what was tested and what faults were corrected."}, {"criterion": "References", "points": 10, "description": "Sources for documentation, code or designs used or adapted."}]',100,3.5714,1,2);
INSERT OR IGNORE INTO assignments(id,school_id,course_id,title,instructions,resource_url,rubric_json,max_score,weight,published,week) VALUES('asg-e-w3','school-subwares','course-subwares-embedded','Week 3 practical: Digital and Analog Electronics','Practical: Read a digital input and an analog input, then use the values to control an output.

Submit: Code, circuit diagram and recorded readings.

Include the five pieces of evidence in the rubric. File name example: Advanced_Week03_FullName_Digital.pdf','','[{"criterion": "Circuit diagram or photograph", "points": 25, "description": "Components, connections and microcontroller pins are visible and labelled."}, {"criterion": "Code file", "points": 25, "description": "Complete programme with meaningful names and comments where appropriate."}, {"criterion": "Result proof", "points": 20, "description": "Serial output, measurements, video or a simulator link showing the result."}, {"criterion": "Short technical explanation", "points": 20, "description": "What the system does, how it works, what was tested and what faults were corrected."}, {"criterion": "References", "points": 10, "description": "Sources for documentation, code or designs used or adapted."}]',100,3.5714,1,3);
INSERT OR IGNORE INTO assignments(id,school_id,course_id,title,instructions,resource_url,rubric_json,max_score,weight,published,week) VALUES('asg-e-w4','school-subwares','course-subwares-embedded','Week 4 practical: Sensors and Input Systems','Practical: Develop a sensor-based system such as an automatic night light.

Submit: Circuit evidence, code, readings and a brief test report.

Include the five pieces of evidence in the rubric. File name example: Advanced_Week04_FullName_Sensors.pdf','','[{"criterion": "Circuit diagram or photograph", "points": 25, "description": "Components, connections and microcontroller pins are visible and labelled."}, {"criterion": "Code file", "points": 25, "description": "Complete programme with meaningful names and comments where appropriate."}, {"criterion": "Result proof", "points": 20, "description": "Serial output, measurements, video or a simulator link showing the result."}, {"criterion": "Short technical explanation", "points": 20, "description": "What the system does, how it works, what was tested and what faults were corrected."}, {"criterion": "References", "points": 10, "description": "Sources for documentation, code or designs used or adapted."}]',100,3.5714,1,4);
INSERT OR IGNORE INTO assignments(id,school_id,course_id,title,instructions,resource_url,rubric_json,max_score,weight,published,week) VALUES('asg-e-w5','school-subwares','course-subwares-embedded','Week 5 practical: Output Devices and Actuators','Practical: Create a system with at least one input and two outputs.

Submit: Circuit diagram, code and a demonstration or simulator link.

Include the five pieces of evidence in the rubric. File name example: Advanced_Week05_FullName_Output.pdf','','[{"criterion": "Circuit diagram or photograph", "points": 25, "description": "Components, connections and microcontroller pins are visible and labelled."}, {"criterion": "Code file", "points": 25, "description": "Complete programme with meaningful names and comments where appropriate."}, {"criterion": "Result proof", "points": 20, "description": "Serial output, measurements, video or a simulator link showing the result."}, {"criterion": "Short technical explanation", "points": 20, "description": "What the system does, how it works, what was tested and what faults were corrected."}, {"criterion": "References", "points": 10, "description": "Sources for documentation, code or designs used or adapted."}]',100,3.5714,1,5);
INSERT OR IGNORE INTO assignments(id,school_id,course_id,title,instructions,resource_url,rubric_json,max_score,weight,published,week) VALUES('asg-e-w6','school-subwares','course-subwares-embedded','Week 6 practical: Transistors, Diodes and Power Management','Practical: Control a suitable low-voltage motor or load using a transistor and protection diode.

Submit: Labelled circuit, code and an explanation of the power arrangement.

Include the five pieces of evidence in the rubric. File name example: Advanced_Week06_FullName_Transistors,.pdf','','[{"criterion": "Circuit diagram or photograph", "points": 25, "description": "Components, connections and microcontroller pins are visible and labelled."}, {"criterion": "Code file", "points": 25, "description": "Complete programme with meaningful names and comments where appropriate."}, {"criterion": "Result proof", "points": 20, "description": "Serial output, measurements, video or a simulator link showing the result."}, {"criterion": "Short technical explanation", "points": 20, "description": "What the system does, how it works, what was tested and what faults were corrected."}, {"criterion": "References", "points": 10, "description": "Sources for documentation, code or designs used or adapted."}]',100,3.5714,1,6);
INSERT OR IGNORE INTO assignments(id,school_id,course_id,title,instructions,resource_url,rubric_json,max_score,weight,published,week) VALUES('asg-e-w7','school-subwares','course-subwares-embedded','Week 7 practical: Communication Protocols','Practical: Establish communication with a suitable module or peripheral using one of the protocols.

Submit: Wiring diagram, code and evidence of successful communication.

Include the five pieces of evidence in the rubric. File name example: Advanced_Week07_FullName_Communication.pdf','','[{"criterion": "Circuit diagram or photograph", "points": 25, "description": "Components, connections and microcontroller pins are visible and labelled."}, {"criterion": "Code file", "points": 25, "description": "Complete programme with meaningful names and comments where appropriate."}, {"criterion": "Result proof", "points": 20, "description": "Serial output, measurements, video or a simulator link showing the result."}, {"criterion": "Short technical explanation", "points": 20, "description": "What the system does, how it works, what was tested and what faults were corrected."}, {"criterion": "References", "points": 10, "description": "Sources for documentation, code or designs used or adapted."}]',100,3.5714,1,7);
INSERT OR IGNORE INTO assignments(id,school_id,course_id,title,instructions,resource_url,rubric_json,max_score,weight,published,week) VALUES('asg-e-synopsis','school-subwares','course-subwares-embedded','Capstone synopsis (1 to 2 pages)','Submit a 1-2 page synopsis for tutor approval. Include: 1) project title and the problem it addresses; 2) how the proposed system works, with a block diagram or clear description; 3) parts and components list; 4) circuit sketch or simulator screenshot; 5) code plan: inputs, outputs and control logic; 6) test plan and expected results; 7) build timeline for Weeks 9 and 10; 8) references.

Your tutor will return one decision: Approved, Approved with changes, or Revise and resubmit. Begin the build only after approval.

Suggested projects: digital clock with calendar and alarm; automatic water-level monitoring and pump control; temperature monitoring and control; smart security or intrusion alarm; servo-controlled gate or access control prototype; IoT monitoring with a suitable Wi-Fi microcontroller.','','[{"criterion": "Title and problem", "points": 10, "description": "Clear title and a real problem the project addresses."}, {"criterion": "How it works", "points": 15, "description": "Operation explained with a block diagram or clear description."}, {"criterion": "Parts list", "points": 10, "description": "Complete and realistic list of components."}, {"criterion": "Circuit sketch", "points": 10, "description": "Readable sketch or simulator screenshot."}, {"criterion": "Code plan", "points": 15, "description": "Inputs, outputs and control logic are planned."}, {"criterion": "Test plan", "points": 15, "description": "Tests and expected results are defined."}, {"criterion": "Timeline", "points": 15, "description": "Realistic plan for Weeks 9 and 10."}, {"criterion": "References", "points": 10, "description": "Sources are listed."}]',100,5,1,8);
INSERT OR IGNORE INTO assignments(id,school_id,course_id,title,instructions,resource_url,rubric_json,max_score,weight,published,week) VALUES('asg-e-progress','school-subwares','course-subwares-embedded','Capstone progress update','Submit a progress update with a photograph or screenshot and a brief explanation of what is built, what works, and what you will finish next. Prepare your circuit diagram, commented code, parts list, test evidence and presentation. This update is not marked but your tutor will give feedback.','','[{"criterion": "Progress shown", "points": 10, "description": "A photograph or screenshot shows real progress."}, {"criterion": "Explanation", "points": 10, "description": "Clear note on what works and what is next."}]',20,0,1,9);
INSERT OR IGNORE INTO assignments(id,school_id,course_id,title,instructions,resource_url,rubric_json,max_score,weight,published,week) VALUES('asg-e-capstone','school-subwares','course-subwares-embedded','Capstone project and presentation','Demonstrate your completed project, explain how it works and answer technical questions. Suggested format: a five-minute presentation followed by up to two minutes of questions. Slides cover: project title and problem; system operation and components; circuit or block diagram; how the programme works; live demonstration or recorded evidence; challenges, troubleshooting and lessons learned.

Submit: a working physical project or an approved simulation, circuit diagram, commented code, parts list, test evidence and documentation.','','[{"criterion": "Working project", "points": 30, "description": "Works reliably and meets the approved project objectives."}, {"criterion": "Circuit design and wiring", "points": 15, "description": "Correct, safe, neat and clearly documented."}, {"criterion": "Code quality", "points": 15, "description": "Readable, structured, functional and appropriately commented."}, {"criterion": "Documentation and references", "points": 10, "description": "Diagrams, parts list, test evidence and sources."}, {"criterion": "Presentation", "points": 15, "description": "Clear explanation, effective demonstration and sound answers."}, {"criterion": "Debugging and problem-solving", "points": 10, "description": "Explains faults, testing steps and corrections."}, {"criterion": "Creativity or extra feature", "points": 5, "description": "A useful, well-executed enhancement."}]',100,40,1,10);
INSERT OR IGNORE INTO quizzes(id,school_id,course_id,week,title,instructions,time_limit_min,weight,max_attempts,published) VALUES('qz-e-q4','school-subwares','course-subwares-embedded',4,'Technical quiz 1: inputs and sensors','Five questions on digital and analog inputs and sensors.',NULL,5,1,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-e-q4-1','qz-e-q4',0,'What range of values does analogRead() return on a standard Arduino Uno?','["0 to 255", "0 to 1023", "0 to 5", "-512 to 511"]',1,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-e-q4-2','qz-e-q4',1,'A push button wired with a pull-down resistor reads what when it is NOT pressed?','["HIGH", "LOW", "Random values", "An analog value of 512"]',1,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-e-q4-3','qz-e-q4',2,'An LDR''s resistance does what as light increases?','["Increases", "Decreases", "Stays the same", "Becomes infinite"]',1,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-e-q4-4','qz-e-q4',3,'An LM35 outputs 10 mV per degree Celsius. A reading of 0.25 V is about:','["2.5 C", "25 C", "250 C", "0.25 C"]',1,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-e-q4-5','qz-e-q4',4,'Why is a resistor used in series with an LED?','["To make it brighter", "To limit current and protect it", "To store energy", "To change its colour"]',1,1);
INSERT OR IGNORE INTO quizzes(id,school_id,course_id,week,title,instructions,time_limit_min,weight,max_attempts,published) VALUES('qz-e-q7','school-subwares','course-subwares-embedded',7,'Technical quiz 2: power and communication','Five questions on transistor switching, power and protocols.',NULL,5,1,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-e-q7-1','qz-e-q7',0,'Why can a microcontroller pin not usually drive a motor directly?','["Pins cannot supply enough current", "Motors need data signals", "Pins only output 12 V", "Motors only work with AC"]',0,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-e-q7-2','qz-e-q7',1,'What is the job of a protection (flyback) diode across a motor?','["Speed it up", "Absorb voltage spikes when the motor switches off", "Reduce the supply voltage", "Store data"]',1,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-e-q7-3','qz-e-q7',2,'When using an external supply for a load, you must also:','["Leave grounds separate", "Connect the grounds together (common ground)", "Remove the microcontroller", "Use only 3.3 V"]',1,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-e-q7-4','qz-e-q7',3,'Which protocol uses SDA and SCL lines and device addresses?','["UART", "I2C", "SPI", "PWM"]',1,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-e-q7-5','qz-e-q7',4,'Which protocol uses a separate chip-select line for each device?','["SPI", "I2C", "UART", "Analog"]',0,1);
INSERT OR IGNORE INTO quizzes(id,school_id,course_id,week,title,instructions,time_limit_min,weight,max_attempts,published) VALUES('qz-e-final','school-subwares','course-subwares-embedded',10,'Final assessment','A suggested 60-minute assessment covering the advanced programme: technical concepts, circuit interpretation, programming logic, safe practice and troubleshooting. One attempt.',60,20,1,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-e-final-1','qz-e-final',0,'Which function runs once when an Arduino sketch starts?','["loop()", "setup()", "main()", "start()"]',1,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-e-final-2','qz-e-final',1,'Which call makes pin 13 an output?','["pinMode(13, OUTPUT)", "digitalRead(13)", "analogWrite(13)", "delay(13)"]',0,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-e-final-3','qz-e-final',2,'What does digitalWrite(8, HIGH) do on an output pin?','["Reads the pin", "Sets the pin to the high voltage level", "Turns the pin into an input", "Stops the programme"]',1,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-e-final-4','qz-e-final',3,'A 5 V supply drives an LED (forward voltage 2 V) at 15 mA. Which resistor is closest?','["22 ohm", "200 ohm", "2 k ohm", "20 k ohm"]',1,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-e-final-5','qz-e-final',4,'What is the purpose of the delay() function?','["Pauses the programme for a time", "Reads a sensor", "Sets pin mode", "Ends loop()"]',0,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-e-final-6','qz-e-final',5,'Which is the safest first step when your circuit does not work?','["Replace every component", "Check power and wiring before anything else", "Rewrite the code", "Increase the supply voltage"]',1,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-e-final-7','qz-e-final',6,'An NPN transistor used as a switch needs its base driven through:','["A resistor", "Nothing at all", "A capacitor only", "A second microcontroller"]',0,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-e-final-8','qz-e-final',7,'Which communication method needs only TX and RX between two devices?','["I2C", "SPI", "UART", "USB hub"]',2,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-e-final-9','qz-e-final',8,'PWM on an output pin is mainly used to:','["Vary the average power, such as LED brightness or servo position", "Read analog values", "Measure resistance", "Update firmware"]',0,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-e-final-10','qz-e-final',9,'Before powering a new circuit you should always:','["Check polarity and component ratings", "Connect everything to 12 V", "Remove all resistors", "Touch the pins to test"]',0,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-e-final-11','qz-e-final',10,'A sensor reading jumps around randomly. A likely cause is:','["A floating (unconnected) input or loose wire", "A correct pull-up resistor", "A shared ground", "A short delay()"]',0,1);
INSERT OR IGNORE INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES('qq-e-final-12','qz-e-final',11,'What must you do when you adapt example code in your project?','["Mark it in a comment and cite it", "Nothing, examples are free", "Delete the comments", "Hide the source"]',0,1);
