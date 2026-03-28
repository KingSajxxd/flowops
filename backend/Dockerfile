# Use a lightweight Node image
FROM node:24-alpine

# Set the working directory inside the container
WORKDIR /app

# Copy package files and install dependencies
COPY package*.json ./
RUN npm install

# Copy the rest of the game engine code
COPY . .

# Expose the port the app runs on
EXPOSE 3000

# Command to run the engine
CMD ["node", "server.js"]