-- KEYS[1]: panelKey
-- ARGV[1]: newRole
-- ARGV[2]: newRound

local panelKey = KEYS[1]
local newRole = ARGV[1]
local newRound = ARGV[2]

local status = redis.call('HGET', panelKey, 'status')
if status ~= 'idle' then
    return false
end

redis.call('HMSET', panelKey, 'role', newRole, 'round', newRound)
return true
