-- KEYS[1]: panel:{panelId}
-- ARGV[1]: interviewerId

local panelKey = KEYS[1]
local interviewerId = ARGV[1]

-- 1. Check if panel is idle
local status = redis.call('HGET', panelKey, 'status')
if status ~= 'idle' then
    return nil
end

-- 2. Get role and round for the panel
local role = redis.call('HGET', panelKey, 'role')
local round = redis.call('HGET', panelKey, 'round')

if not role or not round then
    return nil
end

-- 3. Scan the next 10 students from the waiting queue
local queueKey = 'waiting:' .. role .. ':' .. round
local members = redis.call('ZRANGE', queueKey, 0, 9)

if not members or #members == 0 then
    -- Queue is empty
    return nil
end

local assignedStudent = nil
for i=1, #members do
    local studentId = members[i]
    local seenKey = 'student:' .. studentId .. ':seenBy'
    local hasSeen = redis.call('SISMEMBER', seenKey, interviewerId)
    if hasSeen == 0 then
        assignedStudent = studentId
        break
    end
end

if not assignedStudent then
    return nil -- No eligible student in the scanned window
end

-- 4. Mark panel as busy and assign student
redis.call('ZREM', queueKey, assignedStudent)
redis.call('HSET', panelKey, 'status', 'busy', 'currentStudentId', assignedStudent)

return assignedStudent
